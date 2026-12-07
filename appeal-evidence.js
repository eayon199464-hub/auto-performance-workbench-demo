/* Appeal records keep file metadata. The static demo stores the file contents in this browser. */
(() => {
  'use strict';

  const dbName = 'performance-appeal-evidence';
  const fileStore = 'files';
  const attachmentLimit = 10;
  const extensions = {
    pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
    odp: 'application/vnd.oasis.opendocument.presentation', rtf: 'application/rtf', txt: 'text/plain', csv: 'text/csv',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
    bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff',
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg',
    mkv: 'video/x-matroska', avi: 'video/x-msvideo', mpg: 'video/mpeg', mpeg: 'video/mpeg', '3gp': 'video/3gpp',
  };
  const accept = Object.keys(extensions).map(ext => '.' + ext).join(',');
  let connection;

  function database() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(fileStore);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('其他页面正在占用附件库，请关闭后重试。'));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
    }).catch(error => { connection = undefined; throw error; });
    return connection;
  }

  async function writeFiles(entries, remove = false) {
    if (!entries.length) return;
    const db = await database();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(fileStore, 'readwrite');
      const store = transaction.objectStore(fileStore);
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error || new Error('附件写入已中断。'));
      try {
        for (const {meta, file} of entries) {
          if (remove) store.delete(meta.id);
          else store.put(file, meta.id);
        }
      } catch (error) {
        transaction.abort();
        reject(error);
      }
    });
  }

  async function localFile(id) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const request = db.transaction(fileStore).objectStore(fileStore).get(id);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, action) {
    const node = element('button', text, 'pa-link');
    node.type = 'button';
    node.onclick = action;
    return node;
  }

  function sizeText(size) {
    if (!Number.isFinite(size) || size < 0) return '';
    if (size < 1024) return size + ' B';
    if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
    return (size / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function fileType(name) {
    const value = String(name);
    const dot = value.lastIndexOf('.');
    if (dot < 0) return '';
    const ext = value.slice(dot + 1).toLowerCase();
    return Object.hasOwn(extensions, ext) ? extensions[ext] : '';
  }

  function previewKind(type) {
    if (type === 'application/pdf') return 'pdf';
    if (type === 'text/plain' || type === 'text/csv') return 'text';
    if (type.startsWith('image/')) return 'image';
    if (type.startsWith('video/')) return 'video';
    return '';
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    // Allow the browser time to begin reading large files.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function preview(blob, meta, parent) {
    const type = fileType(meta.name);
    const kind = previewKind(type);
    const dialog = element('dialog');
    dialog.setAttribute('aria-label', '预览附件 ' + meta.name);
    dialog.style.cssText = 'max-width:min(920px,92vw);width:86vw;max-height:85vh;overflow:auto;padding:20px;border:1px solid #d5dce5;border-radius:8px';
    const title = element('strong', meta.name);
    title.style.overflowWrap = 'anywhere';
    const toolbar = element('div', undefined, 'pa-actions');
    toolbar.append(button('下载', () => download(blob, meta.name)), button('关闭', () => dialog.close()));
    const content = element('div');
    const hint = element('p', '', 'pa-note');
    hint.setAttribute('role', 'status');
    dialog.append(title, toolbar, content, hint);
    document.body.append(dialog);
    let url;
    const observer = new MutationObserver(() => { if (!parent.isConnected && dialog.open) dialog.close(); });
    dialog.addEventListener('close', () => {
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
      dialog.remove();
    }, {once: true});
    try {
      dialog.showModal();
      observer.observe(document.body, {childList: true, subtree: true});
      if (kind === 'text') {
        const text = element('pre', await blob.slice(0, 65536).text());
        text.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;max-height:58vh;overflow:auto';
        content.append(text);
        if (blob.size > 65536) hint.textContent = '已显示文件开头，可下载查看全文。';
        return;
      }
      url = URL.createObjectURL(blob.slice(0, blob.size, type));
      let media;
      if (kind === 'pdf') {
        media = element('object');
        media.type = type;
        media.data = url;
        media.style.cssText = 'display:block;width:100%;height:60vh';
        media.append(element('p', '当前浏览器无法预览此 PDF，请下载查看。'));
      } else {
        media = element(kind === 'video' ? 'video' : 'img');
        media.style.cssText = 'display:block;max-width:100%;max-height:60vh;margin:8px auto';
        if (kind === 'video') { media.controls = true; media.playsInline = true; media.preload = 'metadata'; }
        else media.alt = meta.name;
        media.onerror = () => { hint.textContent = '当前浏览器无法预览此格式，请下载查看。'; };
        media.src = url;
      }
      content.append(media);
    } catch (error) {
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
      dialog.remove();
      throw error;
    }
  }

  function row(entry, getFile, notify, onRemove) {
    const node = element('div');
    node.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;padding:6px 0';
    const label = element('span', entry.name);
    label.style.overflowWrap = 'anywhere';
    node.append(label);
    const size = sizeText(entry.size);
    if (size) node.append(element('small', size));
    async function open(asPreview) {
      try {
        const file = await getFile();
        if (!node.isConnected) return;
        if (!(file instanceof Blob)) {
          notify('此浏览器未保存该附件，请在提交附件的浏览器中查看。');
          return;
        }
        if (asPreview) await preview(file, entry, node);
        else download(file, entry.name);
      } catch {
        notify('附件打开失败，请重试。');
      }
    }
    if (getFile) {
      if (previewKind(fileType(entry.name))) node.append(button('预览', () => open(true)));
      node.append(button('下载', () => open(false)));
    } else {
      node.append(element('small', '历史记录仅保留文件名'));
    }
    if (onRemove) node.append(button('移除', onRemove));
    return node;
  }

  function edit(root) {
    const label = element('label', '佐证附件（选填）');
    const id = 'appeal-file-' + crypto.randomUUID();
    label.htmlFor = id;
    const input = element('input');
    input.id = id;
    input.type = 'file';
    input.multiple = true;
    input.accept = accept;
    const help = element('p', '支持文档、JPG / PNG 图片和 MP4 等视频，每条申诉最多 10 个附件。', 'pa-note');
    const list = element('div');
    const status = element('p', '', 'pa-note');
    status.setAttribute('role', 'status');
    root.replaceChildren(label, input, help, list, status);
    const entries = [];
    let pending;
    function notify(text) { status.textContent = text; }
    function draw() {
      list.replaceChildren(...entries.map(({meta,file},index) => row(meta, () => file, notify, () => {
        if (pending) return;
        entries.splice(index, 1);
        draw();
        notify('已移除 ' + meta.name);
      })));
      input.disabled = Boolean(pending);
    }
    input.onchange = () => {
      const rejected = [];
      const overflow = [];
      for (const file of input.files) {
        const type = fileType(file.name);
        if (!type) { rejected.push(file.name); continue; }
        if (entries.length >= attachmentLimit) { overflow.push(file.name); continue; }
        entries.push({file,meta:{id: crypto.randomUUID(), name: file.name, type, size: file.size}});
      }
      input.value = '';
      draw();
      notify([
        '已选择 ' + entries.length + ' / ' + attachmentLimit + ' 个附件。',
        overflow.length ? '已达到上限，未添加：' + overflow.join('、') : '',
        rejected.length ? '格式暂不支持：' + rejected.join('、') : '',
      ].filter(Boolean).join(' '));
    };
    return {
      async save() {
        if (!pending) {
          pending = writeFiles(entries).then(() => entries.map(({meta}) => ({...meta}))).catch(error => {
            pending = undefined;
            draw();
            const message = error.name === 'QuotaExceededError'
              ? '浏览器附件存储空间不足，请移除部分文件后重试。'
              : '附件保存失败，请检查浏览器存储权限后重试。';
            notify(message);
            throw new Error(message);
          });
          draw();
        }
        return pending;
      },
      async rollback() {
        if (!pending) return;
        await pending;
        try { await writeFiles(entries, true); }
        finally { pending = undefined; draw(); }
      },
      accept() {
        entries.length = 0;
        pending = undefined;
        draw();
      },
    };
  }

  function view(root, attachments) {
    const list = element('div');
    const status = element('p', '', 'pa-note');
    status.setAttribute('role', 'status');
    const records = (Array.isArray(attachments) ? attachments : [attachments]).filter(Boolean);
    for (const record of records) {
      const name = typeof record === 'string' ? record : record.name || record.fileName || record.filename;
      if (!name) continue;
      const id = typeof record === 'object' && record.id;
      const entry = {name, size: record.size};
      list.append(row(entry, id ? () => localFile(id) : null, text => { status.textContent = text; }));
    }
    if (!list.childElementCount) list.append(element('span', '暂无附件', 'pa-note'));
    root.replaceChildren(list, status);
  }

  window.PerfAppealEvidence = {edit, view};
})();
