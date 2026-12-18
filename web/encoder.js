// Full 42×13 indexed frames. Advance the code width exactly as the SAMD51
// decoder does, including when the last pixel crosses a dictionary boundary.
export class GifWriter {
  constructor(buf, w, h, { palette }) {
    this.buf = buf;
    this.n = 0;
    this.bits = Math.log2(palette.length);
    this.put(
      ...new TextEncoder().encode("GIF89a"),
      w,
      0,
      h,
      0,
      0xf0 | (this.bits - 1),
      0,
      0,
    );
    for (const c of palette) this.put(c >> 16, c >> 8, c);
    this.put(
      33,
      255,
      11,
      ...new TextEncoder().encode("NETSCAPE2.0"),
      3,
      1,
      0,
      0,
      0,
    );
  }
  put(...bytes) {
    for (const b of bytes) this.buf[this.n++] = b;
  }
  addFrame(x, y, w, h, ids, { delay }) {
    this.put(
      33,
      249,
      4,
      4,
      delay,
      delay >> 8,
      0,
      0,
      44,
      x,
      0,
      y,
      0,
      w,
      0,
      h,
      0,
      0,
      this.bits,
    );
    const clear = 1 << this.bits,
      dict = new Map(),
      data = [];
    let word = 0,
      used = 0,
      width = this.bits + 1,
      next = clear + 2,
      prev = false;
    function emit(code) {
      word |= code << used;
      used += width;
      while (used >= 8) {
        data.push(word & 255);
        word >>>= 8;
        used -= 8;
      }
      if (code !== clear) {
        if (prev && ++next === 1 << width) width++;
        prev = true;
      }
    }
    emit(clear);
    let code = ids[0];
    for (let i = 1; i < ids.length; i++) {
      const key = code * 256 + ids[i];
      if (dict.has(key)) code = dict.get(key);
      else {
        emit(code);
        dict.set(key, clear + 2 + dict.size);
        code = ids[i];
      }
    }
    emit(code);
    emit(clear + 1);
    if (used) data.push(word);
    for (let i = 0; i < data.length; i += 255) {
      let part = data.slice(i, i + 255);
      this.put(part.length, ...part);
    }
    this.put(0);
    return this.n;
  }
  end() {
    this.put(59);
    return this.n;
  }
}
