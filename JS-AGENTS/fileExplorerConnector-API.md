FILE EXPLORER API (http://localhost:3030)
"agentId": "file-explorer"
This agent does global file search, use this only when you need to search globally

GET /findFileByName?name=<exactFileName>&excludeFolder=<folder1,folder2>
Find files by exact name. Excludes hidden dirs by default.
Returns: {"count":2,"files":["/abs/path/file.js"]}

GET /findFileByExtension?type=<ext>&excludeFolder=<folder1,folder2>
Find files by extension. Excludes hidden dirs by default.
Returns: {"count":2,"files":["/abs/path/file.js"]}

GET /searchText?text=hello&excludeFolder=node_modules
Searches for text inside all readable (non-binary) files recursively. This does Case-insensitive search , to search text with space pass %20 instead of space and this api returns response like: {
  "search": "hello",
  "count": 2,
  "results": [
    {
      "file": "/path/app.js",
      "matches": [
        {
          "lineNumber": 12,
          "line": "console.log('hello world');"
        }
      ]
    }
  ]
}

GET /readFile?path=/full/path/to/file
Returns response like: {"path":"/full/path","size":1234,"content":"..."}
Blocks binary files: pdf,doc,docx,ppt,pptx,xls,xlsx,png,jpg,jpeg,gif,bmp,webp,mp3,mp4,wav,avi,mkv,mov,exe,dll,bin,iso,zip,rar,7z

GET /
Opens an embedded web-based file explorer. Folders can be opened in-place and files can be previewed in the page text area.

GET /browse?dir=<absoluteDirectoryPath>
Lists the direct folders and files in a directory. If dir is omitted, lists the agent base directory.
Paths are restricted to the configured base directory.
Returns: {"baseDir":"/abs/base","currentDir":"/abs/base/subdir","entries":[{"name":"src","type":"folder","path":"/abs/base/subdir/src"},{"name":"README.md","type":"file","path":"/abs/base/subdir/README.md"}]}

GET /fileExplore
Opens the embedded file explorer at the agent BASE_DIR.

GET /fileExplore/<relative-directory>
Opens the embedded file explorer at BASE_DIR/<relative-directory>, for example /fileExplore/sqlConnector.
