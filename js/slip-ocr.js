// SlipOcr — reads text from slip images inside this browser; images are never uploaded
window.SlipOcr = {
  SCRIPT: 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js',

  _load() {
    if (window.Tesseract) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = this.SCRIPT;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error('ดาวน์โหลดตัวอ่านสลิปไม่ได้ ตรวจอินเทอร์เน็ต')); };
      document.head.appendChild(script);
    });
  },

  // enlarged grey image read best on the sample slips
  async _gray(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(3, Math.max(1, 1600 / bitmap.width));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const p = image.data;
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = Math.round(0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]);
    ctx.putImageData(image, 0, 0);
    return canvas;
  },

  // onText(file, grayText, originalText) is called for each file in order
  async read(files, onProgress, onText) {
    await this._load();
    const worker = await window.Tesseract.createWorker(['tha', 'eng']);
    try {
      for (const [i, file] of files.entries()) {
        onProgress(i + 1, files.length);
        const gray = await worker.recognize(await this._gray(file));
        const original = await worker.recognize(file);
        onText(file, gray.data.text, original.data.text);
      }
    } finally {
      await worker.terminate();
    }
  }
};
