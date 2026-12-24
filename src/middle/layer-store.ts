/**
 * layer-store.ts — 已存层表（`~/.filaxis/layers.json`，`FILAXIS_LAYERS` 覆盖路径）
 *
 * `filaxis layer save` 写入、或常驻宿主（Daemon / MCP）经 `connect_layer` 自动落盘的
 * 层描述符。CLI、MCP 入口与 Daemon 都从这里取同一份，三条入口对层名与层通配的解析
 * 才一致。库代码与工具集自身不读用户目录——由入口把读取/写入函数注入中层。
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { RuntimeDescriptor } from "../core/base/driver.js";
import { withLocalWriteLock } from "../shared/local-write-lock.js";

export function layerStorePath(): string {
    return process.env.FILAXIS_LAYERS ?? join(homedir(), ".filaxis", "layers.json");
}

/** 文件不存在视为空表；存在但读不出、或形态不对则抛错（坏档不静默当空） */
export function loadLayerStore(): Record<string, RuntimeDescriptor> {
    try {
        const parsed = JSON.parse(readFileSync(layerStorePath(), "utf-8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("层快照必须是对象");
        return Object.assign(Object.create(null), parsed);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return Object.create(null);
        throw error;
    }
}

/** 带锁 + 原子替换更新层快照 */
export function updateLayerStore<T>(update: (store: Record<string, RuntimeDescriptor>) => T): T {
    const path = layerStorePath();
    mkdirSync(dirname(path), { recursive: true });
    return withLocalWriteLock(path, "层快照", () => {
        const store = loadLayerStore();
        const result = update(store);
        const temporary = `${path}.${randomUUID()}.tmp`;
        try {
            writeFileSync(temporary, JSON.stringify(store, null, 2), { flag: "wx", mode: 0o600 });
            renameSync(temporary, path);
        } finally {
            try { unlinkSync(temporary); } catch { /* rename 后临时路径已消失 */ }
        }
        return result;
    });
}

/** 写入或覆盖单条层快照；返回是否覆盖了已有条目 */
export function saveLayerEntry(name: string, descriptor: RuntimeDescriptor): boolean {
    return updateLayerStore((store) => {
        const existed = Object.hasOwn(store, name);
        store[name] = descriptor;
        return existed;
    });
}

/** 删除单条层快照；存在并删除返回 true，不存在返回 false */
export function deleteLayerEntry(name: string): boolean {
    return updateLayerStore((store) => {
        if (!Object.hasOwn(store, name)) return false;
        delete store[name];
        return true;
    });
}
