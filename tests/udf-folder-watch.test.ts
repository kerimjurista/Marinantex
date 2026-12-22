import { describe, expect, it } from "vitest";
import { watchFolder, type WatchedFolder } from "@/lib/udf/folder-watch";

const file = (name: string, data = "x", lastModified = 1) => new File([data], name, { lastModified });

function folderOf(files: File[]): WatchedFolder {
  return {
    name: "UYAP",
    async *values() {
      yield { kind: "directory" as const, name: "alt" };
      for (const item of files) yield { kind: "file" as const, name: item.name, getFile: async () => item };
    },
  };
}
const names = (files: File[]) => files.map((item) => item.name);

describe("UYAP klasörünü izleme", () => {
  it("önceden duran dosyayı eklemez, yeni geleni bir kez verir", async () => {
    const files = [file("eski.udf")];
    const read = await watchFolder(folderOf(files));
    files.push(file("karar.udf", "k", 3), file("tensip.pdf", "t", 2));
    expect(await read()).toEqual([]);
    expect(names(await read())).toEqual(["tensip.pdf", "karar.udf"]);
    expect(await read()).toEqual([]);
  });

  it("inmesi bitmemiş dosyayı bekler", async () => {
    const files: File[] = [];
    const read = await watchFolder(folderOf(files));
    files.push(file("karar.udf", ""), file("karar.udf.crdownload"), file(".DS_Store"));
    await read();
    expect(await read()).toEqual([]);
    files.splice(0, 3, file("karar.udf", "yarı", 2));
    expect(await read()).toEqual([]);
    files[0] = file("karar.udf", "tamamı", 3);
    expect(await read()).toEqual([]);
    expect(names(await read())).toEqual(["karar.udf"]);
  });

  it("silinen dosyayı atlar, izin hatasını iletir", async () => {
    let error = new DOMException("", "NotFoundError");
    let broken = false;
    const read = await watchFolder({
      name: "UYAP",
      async *values() {
        if (broken) yield { kind: "file" as const, name: "a.udf", getFile: async () => Promise.reject(error) };
      },
    });
    broken = true;
    expect(await read()).toEqual([]);
    error = new DOMException("", "NotAllowedError");
    await expect(read()).rejects.toThrow();
  });
});
