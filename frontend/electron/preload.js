import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("desktopAPI", {
    platform: process.platform,
});