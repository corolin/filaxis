import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMiddle } from "../src/middle/middle.js";
import { RuntimeStack } from "../src/middle/runtime-stack.js";
import { createAgentToolkit } from "../src/interface/mcp/agent-toolkit.js";
import { SshPtyDriver } from "../src/core/ssh/ssh-pty-driver.js";
import { LocalRuntimeDriver } from "../src/core/local/local-driver.js";
import type { RuntimeDescriptor } from "../src/core/base/driver.js";

describe("layer persistence, jump alias expansion, and connect_layer options", () => {
    test("connect_layer persists new layers and remove_layer cleans them across restarts", async () => {
        const persisted = new Map<string, RuntimeDescriptor>();
        const savedLayers = () => Object.fromEntries(persisted.entries());
        const saveLayer = (name: string, desc: RuntimeDescriptor) => { persisted.set(name, desc); };
        const deleteLayer = (name: string) => { persisted.delete(name); };

        const stack1 = new RuntimeStack();
        const bastion = new SshPtyDriver({
            driver: "ssh",
            target: "bastion.example",
            config: { connParams: { user: "ops", port: 2222 } },
        });
        await stack1.addLayer("bastion-layer", bastion);
        const middle1 = createMiddle({ stack: stack1, savedLayers, saveLayer, deleteLayer });
        const origConnect = stack1.connect.bind(stack1);
        const seenDescriptors: RuntimeDescriptor[] = [];
        stack1.connect = (async (desc: RuntimeDescriptor) => {
            if (desc.driver === "ssh") {
                seenDescriptors.push(desc);
                return new SshPtyDriver(desc);
            }
            return origConnect(desc);
        }) as RuntimeStack["connect"];

        const toolkit1 = createAgentToolkit(stack1, { middle: middle1 });
        await toolkit1.handlers.connect_layer({
            host: "worker-01.internal",
            name: "worker-01",
            jump: "bastion-layer",
            pty: false,
            ssh_bin: "C:/Program Files/Git/usr/bin/ssh.exe",
        });

        expect(seenDescriptors[0]?.config?.pty).toBe(false);
        expect(seenDescriptors[0]?.config?.connParams).toEqual({
            jump: { host: "bastion.example", user: "ops", port: 2222 },
            sshBin: "C:/Program Files/Git/usr/bin/ssh.exe",
        });
        expect(persisted.has("worker-01")).toBe(true);

        // Simulate restart: fresh stack/middle reading the persisted store.
        const stack2 = new RuntimeStack();
        const middle2 = createMiddle({ stack: stack2, savedLayers, saveLayer, deleteLayer });
        const listed = await middle2.ops.listLayers();
        expect(listed.layers.map((l) => l.name)).toContain("worker-01");
        expect(listed.text).toContain("worker-01 [saved]");

        await middle2.ops.removeLayer({ layer: "worker-01" });
        expect(persisted.has("worker-01")).toBe(false);
        const listedAfter = await middle2.ops.listLayers();
        expect(listedAfter.layers.map((l) => l.name)).not.toContain("worker-01");
    });

    test("jump rejects non-SSH layers and layers that already have jump or enterPipeline", async () => {
        const stack = new RuntimeStack();
        await stack.addLayer("local-box", new LocalRuntimeDriver());
        await stack.addLayer("nested", new SshPtyDriver({
            driver: "ssh",
            target: "inner.example",
            config: { enterPipeline: [{ cmd: "docker exec -i app sh" }] },
        }));
        const middle = createMiddle({ stack });
        await expect(middle.ops.connectSsh({ host: "target.example", jump: "local-box" }))
            .rejects.toThrow(/不是 SSH 层/);
        await expect(middle.ops.connectSsh({ host: "target.example", jump: "nested" }))
            .rejects.toThrow(/enter_cmd/);
    });

    test("CLI layer save supports --no-pty and --ssh-bin", async () => {
        const { execSync } = await import("node:child_process");
        const d = mkdtempSync(join(tmpdir(), "fx-layer-opts-"));
        const storePath = join(d, "layers.json").replace(/\\/g, "/");
        const env = { ...process.env, FILAXIS_LAYERS: storePath };
        try {
            execSync(
                'bun bin/filaxis.ts layer save fw --host firewall-01 --no-pty --ssh-bin /opt/bin/ssh',
                { encoding: "utf-8", env, windowsHide: true },
            );
            const store = JSON.parse(readFileSync(storePath, "utf-8")) as Record<string, RuntimeDescriptor>;
            expect(store["fw"]?.config?.pty).toBe(false);
            expect((store["fw"]?.config?.connParams as { sshBin?: string })?.sshBin).toBe("/opt/bin/ssh");
        } finally {
            rmSync(d, { recursive: true, force: true });
        }
    }, 30_000);
});
