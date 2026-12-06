const http = require('http');
const url = require('url');
const fs = require('fs');
const path = require('path');

const PORT = 3030;

/* ------------------ BASE DIR FROM CLI ------------------ */

let BASE_DIR;

if (process.argv[2]) {
    const inputPath = path.resolve(process.argv[2]);

    if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isDirectory()) {
        console.error("Invalid directory provided:", inputPath);
        process.exit(1);
    }

    BASE_DIR = inputPath;
} else {
    BASE_DIR = process.cwd(); // current working directory
}

console.log("Scanning Base Directory:", BASE_DIR);

/* ------------------ BINARY EXTENSION FILTER ------------------ */

const BLOCKED_EXTENSIONS = [
    'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx',
    'png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp',
    'mp3', 'mp4', 'wav', 'avi', 'mkv', 'mov',
    'exe', 'dll', 'bin', 'iso', 'zip', 'rar', '7z'
];

function isBinaryFile(filePath) {
    const ext = path.extname(filePath).toLowerCase().replace('.', '');
    return BLOCKED_EXTENSIONS.includes(ext);
}

/* ------------------ HELPERS ------------------ */

function shouldExclude(folderName, excludeFolders) {
    if (folderName.startsWith('.')) return true;
    if (!excludeFolders || excludeFolders.length === 0) return false;
    return excludeFolders.includes(folderName.toLowerCase());
}

function findFilesByExtension(dir, extension, excludeFolders, results = []) {
    try {
        const files = fs.readdirSync(dir);

        for (const file of files) {
            const fullPath = path.join(dir, file);

            try {
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    if (!shouldExclude(file, excludeFolders)) {
                        findFilesByExtension(fullPath, extension, excludeFolders, results);
                    }
                } else if (file.toLowerCase().endsWith('.' + extension.toLowerCase())) {
                    results.push(fullPath);
                }
            } catch { }
        }
    } catch { }

    return results;
}

function findFileByExactName(dir, filename, excludeFolders, results = []) {
    try {
        const files = fs.readdirSync(dir);

        for (const file of files) {
            const fullPath = path.join(dir, file);

            try {
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    if (!shouldExclude(file, excludeFolders)) {
                        findFileByExactName(fullPath, filename, excludeFolders, results);
                    }
                } else if (file === filename) {
                    results.push(fullPath);
                }
            } catch { }
        }
    } catch { }

    return results;
}

function findTextInFiles(dir, searchText, excludeFolders, results = []) {
    try {
        const files = fs.readdirSync(dir);

        for (const file of files) {
            const fullPath = path.join(dir, file);

            try {
                const stat = fs.statSync(fullPath);

                if (stat.isDirectory()) {
                    if (!shouldExclude(file, excludeFolders)) {
                        findTextInFiles(fullPath, searchText, excludeFolders, results);
                    }
                } else {
                    if (isBinaryFile(fullPath)) continue;

                    try {
                        const content = fs.readFileSync(fullPath, 'utf8');
                        const lines = content.split(/\r?\n/);

                        const matches = [];
                        const lowerSearch = searchText.toLowerCase();

                        lines.forEach((line, index) => {
                            const lowerLine = line.toLowerCase();
                            const foundIndex = lowerLine.indexOf(lowerSearch);

                            if (foundIndex !== -1) {
                                let resultLine = line;

                                if (line.length > 70) {
                                    const start = Math.max(0, foundIndex - 35);
                                    const end = Math.min(line.length, foundIndex + lowerSearch.length + 35);
                                    resultLine = line.substring(start, end);
                                }

                                matches.push({
                                    lineNumber: index + 1,
                                    line: resultLine
                                });
                            }
                        });

                        if (matches.length > 0) {
                            results.push({
                                file: fullPath,
                                matches: matches
                            });
                        }

                    } catch { }
                }
            } catch { }
        }
    } catch { }

    return results;
}

/* ------------------ API HIT TRACKING ------------------ */

const apiHitCounts = {
    'GET /findFileByName': 0,
    'GET /findFileByExtension': 0,
    'GET /searchText': 0,
    'GET /readFile': 0
};

/* ------------------ SERVER ------------------ */

const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    const parsedUrl = url.parse(req.url, true);

    /* -------- HEALTH -------- */
    if (parsedUrl.pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            status: 'UP',
            version: '1.0',
            type: 'agent',
            baseDir: BASE_DIR
        }));
    }

    if (parsedUrl.pathname === '/apidoc' && req.method === 'GET') {
        const content = getApiDocContent();
        if (!content) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'API doc not found' })); }
        res.writeHead(200, { 'Content-Type': 'text/markdown' });
        return res.end(content);
    }

    /* -------- INSIGHT -------- */
    if (parsedUrl.pathname === '/insights') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ apiHitCounts }));
    }

    /* -------- FIND FILE BY NAME -------- */
    if (parsedUrl.pathname === '/findFileByName') {
        apiHitCounts['GET /findFileByName']++;
        const { name, excludeFolder } = parsedUrl.query;

        let excludeFolders = [];
        if (excludeFolder) {
            excludeFolders = excludeFolder
                .split(',')
                .map(f => f.trim().toLowerCase());
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });

        if (!name) {
            return res.end(JSON.stringify({
                error: 'Provide ?name=filename'
            }));
        }

        try {
            const results = findFileByExactName(BASE_DIR, name, excludeFolders);
            return res.end(JSON.stringify({ count: results.length, files: results }));
        } catch (err) {
            res.writeHead(500);
            return res.end(JSON.stringify({ error: err.message }));
        }
    }

    /* -------- FIND FILE BY EXTENSION -------- */
    if (parsedUrl.pathname === '/findFileByExtension') {
        apiHitCounts['GET /findFileByExtension']++;
        const { type, excludeFolder } = parsedUrl.query;

        let excludeFolders = [];
        if (excludeFolder) {
            excludeFolders = excludeFolder
                .split(',')
                .map(f => f.trim().toLowerCase());
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });

        if (!type) {
            return res.end(JSON.stringify({
                error: 'Provide ?type=ext'
            }));
        }

        try {
            const results = findFilesByExtension(BASE_DIR, type, excludeFolders);
            return res.end(JSON.stringify({ count: results.length, files: results }));
        } catch (err) {
            res.writeHead(500);
            return res.end(JSON.stringify({ error: err.message }));
        }
    }

    /* -------- SEARCH TEXT -------- */
    if (parsedUrl.pathname === '/searchText') {
        apiHitCounts['GET /searchText']++;
        const { text, excludeFolder } = parsedUrl.query;

        let excludeFolders = [];
        if (excludeFolder) {
            excludeFolders = excludeFolder
                .split(',')
                .map(f => f.trim().toLowerCase());
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });

        if (!text) {
            return res.end(JSON.stringify({
                error: "Provide ?text=yourSearchText"
            }));
        }

        try {
            const results = findTextInFiles(BASE_DIR, text, excludeFolders);

            return res.end(JSON.stringify({
                search: text,
                count: results.length,
                results: results
            }));
        } catch (err) {
            res.writeHead(500);
            return res.end(JSON.stringify({ error: err.message }));
        }
    }


    /* -------- READ FILE -------- */
    if (parsedUrl.pathname === '/readFile') {
        apiHitCounts['GET /readFile']++;
        const { path: filePath } = parsedUrl.query;

        res.writeHead(200, { 'Content-Type': 'application/json' });

        if (!filePath) {
            return res.end(JSON.stringify({ error: "Provide ?path=/full/path/to/file" }));
        }

        try {
            const resolvedPath = path.resolve(filePath);

            if (!isPathInsideBase(resolvedPath)) {
                res.writeHead(403);
                return res.end(JSON.stringify({ error: "Path is outside the base directory" }));
            }

            if (!fs.existsSync(resolvedPath)) {
                return res.end(JSON.stringify({ error: "File does not exist" }));
            }

            if (!fs.statSync(resolvedPath).isFile()) {
                return res.end(JSON.stringify({ error: "Not a valid file" }));
            }

            if (isBinaryFile(resolvedPath)) {
                return res.end(JSON.stringify({
                    error: "Binary file format not allowed"
                }));
            }

            const content = fs.readFileSync(resolvedPath, 'utf8');

            return res.end(JSON.stringify({
                path: resolvedPath,
                size: content.length,
                content: content
            }));

        } catch (err) {
            res.writeHead(500);
            return res.end(JSON.stringify({ error: err.message }));
        }
    }

    /* -------- EMBEDDED FILE EXPLORER PAGE -------- */
    if ((parsedUrl.pathname === '/fileExplore' || parsedUrl.pathname.startsWith('/fileExplore/')) && req.method === 'GET') {
        let relativePath = parsedUrl.pathname.slice('/fileExplore'.length).replace(/^\/+/, '');
        let initialDir = BASE_DIR;

        try {
            relativePath = decodeURIComponent(relativePath);
            initialDir = path.resolve(BASE_DIR, relativePath);
        } catch {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: 'Invalid explorer path' }));
        }

        const initialBrowse = browseDirectory(initialDir);
        if (initialBrowse.error) {
            const status = initialBrowse.error === 'Directory is outside the base directory' ? 403 : 404;
            res.writeHead(status, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify(initialBrowse));
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>File Explorer</title>
  <style>
    :root { color-scheme: dark; --bg:#0f172a; --panel:#111827; --line:#334155; --text:#e5e7eb; --muted:#94a3b8; --accent:#60a5fa; }
    * { box-sizing:border-box; }
    body { margin:0; height:100vh; overflow:hidden; background:var(--bg); color:var(--text); font-family:system-ui,-apple-system,"Segoe UI",sans-serif; }
    .app { height:100%; display:grid; grid-template-rows:auto 1fr; }
    header { padding:14px 18px; border-bottom:1px solid var(--line); }
    h1 { margin:0 0 8px; font-size:18px; }
    #breadcrumbs { display:flex; flex-wrap:wrap; gap:4px; color:var(--muted); font-size:13px; }
    .crumb { border:0; background:none; color:var(--accent); cursor:pointer; padding:2px 4px; }
    .crumb:hover { text-decoration:underline; }
    main { min-height:0; display:grid; grid-template-columns:minmax(240px,38%) 6px 1fr; }
    #tree, #preview { min-height:0; }
    #tree { overflow:auto; padding:10px; }
    #splitter { width:6px; cursor:col-resize; background:#1e293b; border-left:1px solid var(--line); border-right:1px solid var(--line); touch-action:none; }
    #splitter:hover, #splitter:focus { background:var(--accent); outline:none; }
    body.resizing { cursor:col-resize; user-select:none; }
    #preview { display:grid; grid-template-rows:auto 1fr; padding:12px; }
    #previewTitle { margin-bottom:8px; color:var(--muted); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    #content { width:100%; height:100%; min-height:0; border:1px solid var(--line); border-radius:8px; overflow:hidden; }
    .item { width:100%; display:flex; align-items:center; gap:8px; border:0; border-radius:6px; background:transparent; color:var(--text); cursor:pointer; padding:7px 8px; text-align:left; }
    .item:hover { background:#1e293b; }
    .icon { width:20px; text-align:center; }
    .folder { color:#fde68a; }
    .error { color:#fca5a5; padding:8px; }
    @media (max-width:700px) { main { grid-template-columns:1fr; grid-template-rows:40% 60%; } #splitter { display:none; } #tree { border-bottom:1px solid var(--line); } }
  </style>
</head>
<body>
  <div class="app">
    <header><h1>File Explorer</h1><div id="breadcrumbs"></div></header>
    <main>
      <section id="tree" aria-label="Files and folders"></section>
      <div id="splitter" role="separator" aria-label="Resize file explorer" aria-orientation="vertical" tabindex="0"></div>
      <section id="preview">
        <div id="previewTitle">Select a file to preview it</div>
        <div id="content" style="width:100%; height:100%; min-height:0; border:1px solid var(--line); border-radius:8px; overflow:hidden;"></div>
      </section>
    </main>
  </div>
  <script src="https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs/loader.js"></script>
  <script>
    const initialDir = ${JSON.stringify(initialDir).replace(/<\/script/gi, '<\\/script')};
    const tree = document.getElementById('tree');
    const breadcrumbs = document.getElementById('breadcrumbs');
    const content = document.getElementById('content');
    const previewTitle = document.getElementById('previewTitle');
    let monacoEditor = null;
    let monacoApi = null;
    let pendingFile = null;

    require.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs' } });

    require(['vs/editor/editor.main'], function (monaco) {
      monacoApi = monaco;
      monacoEditor = monaco.editor.create(content, {
        value: '',
        language: 'plaintext',
        theme: 'vs-dark',
        readOnly: true,
        automaticLayout: true,
        minimap: { enabled: true },
        lineNumbers: 'on',
        roundedSelection: true,
        scrollBeyondLastLine: false,
        fontSize: 13,
        tabSize: 2,
        wordWrap: 'off'
      });

      if (pendingFile) {
        setEditorContent(pendingFile.content, pendingFile.name);
      }
    });

    function getLanguage(fileName) {
      const extension = fileName.includes('.') ? fileName.split('.').pop().toLowerCase() : '';
      const baseName = fileName.toLowerCase();

      if (baseName === 'dockerfile') return 'dockerfile';
      if (baseName === 'makefile') return 'makefile';

      const languages = {
        js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
        json: 'json', jsonc: 'json', html: 'html', htm: 'html', css: 'css',
        scss: 'scss', less: 'less', md: 'markdown', markdown: 'markdown',
        py: 'python', java: 'java', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp',
        cs: 'csharp', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
        sh: 'shell', bash: 'shell', zsh: 'shell', yaml: 'yaml', yml: 'yaml',
        xml: 'xml', svg: 'xml', sql: 'sql', kt: 'kotlin', swift: 'swift',
        dart: 'dart', vue: 'vue', svelte: 'svelte', toml: 'ini', ini: 'ini',
        properties: 'ini', txt: 'plaintext', log: 'plaintext'
      };

      return languages[extension] || 'plaintext';
    }

    function setEditorContent(fileContent, fileName) {
      if (!monacoEditor || !monacoApi) {
        pendingFile = { content: fileContent, name: fileName };
        content.textContent = fileContent;
        return;
      }

      pendingFile = null;
      const uri = monacoApi.Uri.parse('inmemory://file/' + encodeURIComponent(fileName));
      let model = monacoApi.editor.getModel(uri);
      if (!model) {
        model = monacoApi.editor.createModel(fileContent, getLanguage(fileName), uri);
      } else {
        model.setValue(fileContent);
        monacoApi.editor.setModelLanguage(model, getLanguage(fileName));
      }
      monacoEditor.setModel(model);
    }

    function makeButton(label, className, onClick) {
      const button = document.createElement('button');
      button.className = className;
      button.textContent = label;
      button.addEventListener('click', onClick);
      return button;
    }

    async function openFile(filePath, name) {
      previewTitle.textContent = 'Loading ' + name + '...';
      if (monacoEditor) monacoEditor.setValue('');
      else content.textContent = '';
      try {
        const response = await fetch('/readFile?path=' + encodeURIComponent(filePath));
        const data = await response.json();
        if (data.error) throw new Error(data.error);
        previewTitle.textContent = data.path;
        setEditorContent(data.content, name);
      } catch (error) {
        previewTitle.textContent = name;
        if (monacoEditor) monacoEditor.setValue('');
        else content.textContent = '';
        tree.insertAdjacentHTML('beforeend', '<div class="error"></div>');
        tree.lastElementChild.textContent = error.message;
      }
    }

    async function browse(dirPath, updateUrl = false) {
      tree.innerHTML = '<div>Loading...</div>';
      try {
        const url = dirPath ? '/browse?dir=' + encodeURIComponent(dirPath) : '/browse';
        const response = await fetch(url);
        const data = await response.json();
        if (data.error) throw new Error(data.error);

        tree.innerHTML = '';
        renderBreadcrumbs(data.baseDir, data.currentDir);

        if (updateUrl) {
          let relative = data.currentDir === data.baseDir
            ? ''
            : data.currentDir.slice(data.baseDir.length);
          if (relative.startsWith('/')) relative = relative.slice(1);
          const explorerPath = relative
            ? '/fileExplore/' + relative.split('/').filter(Boolean).map(encodeURIComponent).join('/')
            : '/fileExplore';
          history.pushState({}, '', explorerPath);
        }

        for (const entry of data.entries) {
          const item = makeButton('', 'item ' + (entry.type === 'folder' ? 'folder' : ''), () => {
            if (entry.type === 'folder') browse(entry.path, true);
            else openFile(entry.path, entry.name);
          });
          const icon = document.createElement('span');
          icon.className = 'icon';
          icon.textContent = entry.type === 'folder' ? '📁' : '📄';
          const name = document.createElement('span');
          name.textContent = entry.name;
          item.append(icon, name);
          tree.appendChild(item);
        }

        if (data.entries.length === 0) tree.textContent = 'This folder is empty';
      } catch (error) {
        tree.innerHTML = '';
        const message = document.createElement('div');
        message.className = 'error';
        message.textContent = error.message;
        tree.appendChild(message);
      }
    }

    function renderBreadcrumbs(baseDir, currentDir) {
      breadcrumbs.innerHTML = '';
      const relative = currentDir === baseDir ? '' : currentDir.slice(baseDir.length);
      const parts = relative ? relative.split('/').filter(Boolean) : [];
      let absolute = baseDir;

      breadcrumbs.appendChild(makeButton('Base', 'crumb', () => browse(baseDir, true)));
      for (const part of parts) {
        absolute = absolute + (absolute.endsWith('/') ? '' : '/') + part;
        breadcrumbs.appendChild(document.createTextNode(' / '));
        const destination = absolute;
        breadcrumbs.appendChild(makeButton(part, 'crumb', () => browse(destination, true)));
      }
    }

    browse(initialDir);

    const main = document.querySelector('main');
    const splitter = document.getElementById('splitter');

    let splitting = false;

    function setSidebarWidth(width) {
      if (window.innerWidth <= 700) return;
      const minimum = 180;
      const maximum = Math.max(minimum, window.innerWidth - 300);
      const sidebarWidth = Math.min(maximum, Math.max(minimum, width));
      main.style.gridTemplateColumns = sidebarWidth + 'px 6px 1fr';
      splitter.setAttribute('aria-valuenow', String(Math.round(sidebarWidth)));
      try { localStorage.setItem('fileExplorerSidebarWidth', String(sidebarWidth)); } catch {}
      if (monacoEditor) monacoEditor.layout();
    }

    try {
      const savedWidth = Number(localStorage.getItem('fileExplorerSidebarWidth'));
      if (savedWidth > 0) setSidebarWidth(savedWidth);
    } catch {}

    splitter.addEventListener('pointerdown', event => {
      if (window.innerWidth <= 700) return;
      splitting = true;
      document.body.classList.add('resizing');
      splitter.setPointerCapture(event.pointerId);
    });

    splitter.addEventListener('pointermove', event => {
      if (!splitting) return;
      const mainRect = main.getBoundingClientRect();
      setSidebarWidth(event.clientX - mainRect.left);
    });

    splitter.addEventListener('pointerup', event => {
      splitting = false;
      document.body.classList.remove('resizing');
      if (splitter.hasPointerCapture(event.pointerId)) splitter.releasePointerCapture(event.pointerId);
    });

    splitter.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const treeWidth = tree.getBoundingClientRect().width;
      setSidebarWidth(treeWidth + (event.key === 'ArrowRight' ? 24 : -24));
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth <= 700) {
        main.style.gridTemplateColumns = '';
      } else {
        const savedWidth = Number(localStorage.getItem('fileExplorerSidebarWidth'));
        if (savedWidth > 0) setSidebarWidth(savedWidth);
      }
    });
  </script>
</body>
</html>`);
    }

    /* -------- BROWSE DIRECTORY -------- */
    if (parsedUrl.pathname === '/browse') {
        const dir = parsedUrl.query.dir;
        const targetDir = dir ? path.resolve(dir) : BASE_DIR;

        const result = browseDirectory(targetDir);
        if (result.error) {
            res.writeHead(result.error === 'Directory is outside the base directory' ? 403 : 404, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ error: result.error }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(result));
    }

    /* -------- 404 -------- */
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
});

function getApiDocContent() {
  const scriptPath = process.argv[1];
  const dir = path.dirname(scriptPath);
  const baseName = path.basename(scriptPath, path.extname(scriptPath));
  const apiFileName = `${baseName}-API.md`;
  const sameDirPath = path.join(dir, apiFileName);
  if (fs.existsSync(sameDirPath)) return fs.readFileSync(sameDirPath, 'utf-8');
  const parentDirPath = path.join(dir, '..', apiFileName);
  if (fs.existsSync(parentDirPath)) return fs.readFileSync(parentDirPath, 'utf-8');
  return null;
}

function isPathInsideBase(targetPath) {
    const resolvedBase = path.resolve(BASE_DIR);
    const resolvedTarget = path.resolve(targetPath);
    return resolvedTarget === resolvedBase || resolvedTarget.startsWith(resolvedBase + path.sep);
}

function browseDirectory(dirPath) {
    const resolvedPath = path.resolve(dirPath);

    if (!isPathInsideBase(resolvedPath)) {
        return { error: 'Directory is outside the base directory' };
    }

    if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isDirectory()) {
        return { error: 'Directory does not exist' };
    }

    const entries = fs.readdirSync(resolvedPath, { withFileTypes: true })
        .map(entry => ({
            name: entry.name,
            type: entry.isDirectory() ? 'folder' : 'file',
            path: path.join(resolvedPath, entry.name)
        }))
        .sort((a, b) => {
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
            return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        });

    return {
        baseDir: BASE_DIR,
        currentDir: resolvedPath,
        entries
    };
}

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
});