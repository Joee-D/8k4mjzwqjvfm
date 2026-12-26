// bilibili-proto.js

const url = $request.url;

// 字节级 protobuf 工具

function vint(value) {
  const out = [];
  while (value > 0x7f) {
    out.push((value & 0x7f) | 0x80);
    value = Math.floor(value / 128);
  }
  out.push(value);
  return Uint8Array.from(out);
}

// 把 message 解析为字段数组；body 是 length-delimited 内容，value 是 varint 值
function parseFields(message) {
  const fields = [];
  let i = 0;
  while (i < message.length) {
    const start = i;
    let tag = 0,
      s = 0;
    while (true) {
      const x = message[i++];
      tag |= (x & 0x7f) << s;
      if (!(x & 0x80)) break;
      s += 7;
    }
    const no = tag >>> 3;
    const wt = tag & 7;
    let body;
    let value;
    if (wt === 0) {
      value = 0;
      let vs = 0;
      while (true) {
        const x = message[i++];
        value += (x & 0x7f) * 2 ** vs;
        if (!(x & 0x80)) break;
        vs += 7;
      }
    } else if (wt === 1) {
      i += 8;
    } else if (wt === 2) {
      let len = 0,
        ls = 0;
      while (true) {
        const x = message[i++];
        len |= (x & 0x7f) << ls;
        if (!(x & 0x80)) break;
        ls += 7;
      }
      body = message.subarray(i, i + len);
      i += len;
    } else if (wt === 5) {
      i += 4;
    } else {
      throw new Error("unsupported wire type " + wt);
    }
    fields.push({ no, wt, value, raw: message.subarray(start, i), body });
  }
  return fields;
}

// 由字段数组重新拼回 message；未改动字段直接复用 raw
function build(fields) {
  const chunks = [];
  for (const field of fields) {
    if (field.raw) {
      chunks.push(field.raw);
      continue;
    }
    if (field.wt !== 2) {
      throw new Error("cannot rebuild field " + field.no);
    }
    chunks.push(vint((field.no << 3) | 2), vint(field.body.length), field.body);
  }
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

// visitField 返回 false 删除字段，Uint8Array 替换字段内容；没有改动时返回 null
function editFields(message, visitField) {
  const fields = parseFields(message);
  let changed = false;
  const out = [];
  for (const field of fields) {
    const result = visitField(field);
    if (result === false) {
      changed = true;
      continue;
    }
    if (result instanceof Uint8Array) {
      changed = true;
      field.body = result;
      field.raw = null;
    }
    out.push(field);
  }
  return changed ? build(out) : null;
}

// 删除指定编号的字段；shouldRemove 可以再限定删除条件
function removeFields(message, fieldNumbers, shouldRemove = () => true) {
  return editFields(
    message,
    field => !fieldNumbers.includes(field.no) || !shouldRemove(field),
  );
}

const AD_TYPE_NAME = "bilibili.ad.v1.SourceContentDto";
// latin1 每字节映射一字符，可安全用于二进制中的 ASCII 匹配
const AD_TYPE_DECODER = new TextDecoder("latin1");

function hasAd(bytes) {
  return AD_TYPE_DECODER.decode(bytes).includes(AD_TYPE_NAME);
}

// 接口过滤

// 关联推荐卡类型：4 游戏、5 广告、11 课程
const AD_RELATE_CARD_TYPES = [4, 5, 11];

function isAdRelateCard(card) {
  const type = parseFields(card).find(field => field.no === 1 && field.wt === 0);
  return Boolean(type && AD_RELATE_CARD_TYPES.includes(type.value)) || hasAd(card);
}

// 逐层过滤 View.tab → tabModule → tab → module → relates → card
function filterViewTab(message) {
  return editFields(message, tabModule => {
    if (tabModule.no !== 1 || !tabModule.body) return true;
    return editFields(tabModule.body, tab => {
      if (tab.no !== 2 || !tab.body) return true;
      return editFields(tab.body, module => {
        if (module.no !== 2 || !module.body) return true;
        return editFields(module.body, relates => {
          if (relates.no !== 22 || !relates.body) return true;
          return editFields(relates.body, card => {
            if (card.no !== 1 || !card.body) return true;
            return !isAdRelateCard(card.body);
          });
        });
      });
    });
  });
}

// View：删除整个 cm（field 7），并过滤 tab 内的关联推荐广告卡
function filterView(message) {
  return editFields(message, field => {
    if (field.no === 7) return false;
    if (field.no === 5 && field.body) return filterViewTab(field.body);
    return true;
  });
}

// DynAll：删除 upList（field 2）
function filterDynAll(message) {
  return removeFields(message, [2]);
}

// AIRelateAsync：删除广告容器（field 1）；推荐列表（field 2→1→22→1）只删广告卡片，
// 容器内整体带广告标记的字段（如 field 46）直接删除
function filterAirRelate(message) {
  return editFields(message, field => {
    if (field.no === 1) return false;
    if (field.no !== 2 || !field.body) return true;
    return editFields(field.body, child => {
      if (child.no !== 1 || !child.body) return true;
      return editFields(child.body, recommendation => {
        if (recommendation.no === 22 && recommendation.body) {
          return editFields(
            recommendation.body,
            item => !(item.no === 1 && item.body && hasAd(item.body)),
          );
        }
        return !(recommendation.body && hasAd(recommendation.body));
      });
    });
  });
}

// PlayPause：删除暂停广告（field 3）
function filterPlayPause(message) {
  return removeFields(message, [3], field => Boolean(field.body && hasAd(field.body)));
}

function processEndpoint(message) {
  if (url.includes("viewunite.v1.View/View")) return filterView(message);
  if (url.includes("View/AIRelateAsync")) return filterAirRelate(message);
  if (url.includes("View/PlayPause")) return filterPlayPause(message);
  if (url.includes("Dynamic/DynAll")) return filterDynAll(message);
  return null;
}

// gRPC 入口

// 组装 gRPC 帧（1 字节压缩标记 + 4 字节大端长度 + payload）
function frame(payload) {
  const out = new Uint8Array(5 + payload.length);
  new DataView(out.buffer).setUint32(1, payload.length, false);
  out.set(payload, 5);
  return out;
}

// 解出 gRPC 帧中的 message；是否压缩以帧头的 Compressed-Flag 为准
function unframe(body, grpcEncoding) {
  if (!body || body.length < 5) throw new Error("invalid gRPC frame");

  const compressedFlag = body[0];
  const messageLength = new DataView(
    body.buffer,
    body.byteOffset,
    body.byteLength,
  ).getUint32(1, false);
  const message = body.slice(5, 5 + messageLength);

  if (compressedFlag === 0) return message;
  if (compressedFlag !== 1) throw new Error("invalid gRPC compressed flag");
  if (String(grpcEncoding).toLowerCase() !== "gzip") {
    throw new Error("unsupported gRPC encoding " + grpcEncoding);
  }

  const inflated = $utils.ungzip(message);
  if (inflated) return inflated;
  if (message.length === 0) return new Uint8Array(0);
  throw new Error("failed to decompress gRPC message");
}

// 读取 header/trailer 时忽略大小写
function headerValue(headers, name) {
  if (!headers) return undefined;
  const key = Object.keys(headers).find(key => key.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
}

// Surge iOS 6.0+ / Mac 6.12+ 会保留 HTTP/2 的 trailer（gRPC 状态在其中），
// 只有没有 trailer 的旧版本或 HTTP/1.1 响应才需要把 grpc-status 补进响应头
function ensureGrpcStatus(responseHeaders) {
  if (headerValue($response.trailers, "grpc-status") !== undefined) return;
  if (headerValue(responseHeaders, "grpc-status") !== undefined) return;
  responseHeaders["grpc-status"] = "0";
}

function filterProto() {
  const method = $request.method;
  const binaryBody = $response.body;
  const originalResponseHeaders = { ...$response.headers };
  const responseHeaders = { ...$response.headers };

  if (method !== "POST") {
    $done({});
    return;
  }
  let body = binaryBody;
  try {
    const payload = unframe(
      binaryBody,
      headerValue(responseHeaders, "grpc-encoding"),
    );
    const filtered = processEndpoint(payload);
    // 没有改动时保留原始帧和压缩头，避免无谓的解压/重压与体积膨胀
    if (filtered) {
      responseHeaders["grpc-encoding"] = "identity";
      body = frame(filtered);
    }
  } catch (error) {
    console.log(error);
    // 解析失败时恢复原始响应
    Object.keys(responseHeaders).forEach(key => delete responseHeaders[key]);
    Object.assign(responseHeaders, originalResponseHeaders);
  }
  ensureGrpcStatus(responseHeaders);
  $done({ body, headers: responseHeaders });
}

filterProto();
