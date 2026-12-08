const { app, BrowserWindow, dialog } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const http = require("http");

let backendProcess = null;
let mainWindow = null;

function getBackendExePath() {
    if (app.isPackaged) {
        return path.join(process.resourcesPath, "backend", "api_server.exe");
    }
    return path.join(__dirname, "..", "backend", "dist", "api_server.exe");
}

function waitForBackend(url, timeoutMs = 15000) {
    const start = Date.now();
    return new Promise((resolve, reject) => {
        const check = () => {
            http
                .get(url, (res) => {
                    res.resume();
                    if (res.statusCode === 200) resolve();
                    else retry();
                })
                .on("error", retry);
        };

        const retry = () => {
            if (Date.now() - start >= timeoutMs) {
                reject(new Error("Backend server failed to start in time"));
            } else {
                setTimeout(check, 300);
            }
        };

        check();
    });
}

function startBackend() {
    const exePath = getBackendExePath();
    backendProcess = spawn(exePath, ["--host", "127.0.0.1", "--port", "8000"], {
        windowsHide: true,
        stdio: "ignore",
    });
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 820,
        minWidth: 1024,
        minHeight: 680,
        autoHideMenuBar: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
        },
    });

    if (app.isPackaged) {
        mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
    } else {
        mainWindow.loadURL("http://localhost:5173");
    }

    mainWindow.on("closed", () => {
        mainWindow = null;
    });
}

app.whenReady().then(async () => {
    startBackend();
    try {
        await waitForBackend("http://127.0.0.1:8000/api/health");
    } catch (err) {
        dialog.showErrorBox("Pharmacy ERP backend failed to start", err.message);
        app.quit();
        return;
    }
    createWindow();

    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on("window-all-closed", () => {
    if (backendProcess && !backendProcess.killed) {
        backendProcess.kill();
    }
    if (process.platform !== "darwin") {
        app.quit();
    }
});