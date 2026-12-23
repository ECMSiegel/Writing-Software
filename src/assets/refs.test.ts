import { describe, it, expect } from "vitest";
import fixture from "../../tests/fixtures/asset-refs.json";
import { type Project, validateProject } from "../model";
import { bundleAssetRefs, projectAssetRefs } from "./refs";

const data = structuredClone(fixture) as unknown as {
  project: Project;
  versions: Project[];
  expected: Record<"project" | "bundle", { images: string[]; pageCopies: string[]; pdfs: [string, string][] }> & {
    all: string[];
  };
};
const lists = (refs: ReturnType<typeof projectAssetRefs>) => ({
  images: [...refs.images],
  pageCopies: [...refs.pageCopies],
  pdfs: [...refs.pdfs],
});
const picture = (assetId: string) => ({
  type: "doc",
  content: [{ type: "image", attrs: { assetId, alt: "", title: null, width: null, height: null } }],
});

describe("the files a project uses", () => {
  it("the fixture is made of projects the app accepts", () => {
    for (const project of [data.project, ...data.versions])
      expect(() => validateProject(structuredClone(project))).not.toThrow();
  });

  it("lists the project's own four files", () => {
    expect(lists(projectAssetRefs(data.project))).toEqual(data.expected.project);
  });

  it("lists all seven with the named versions, and keeps a PDF's first name", () => {
    const refs = bundleAssetRefs(data.project, data.versions);
    expect(lists(refs)).toEqual(data.expected.bundle);
    expect([...refs.images, ...refs.pageCopies, ...refs.pdfs.keys()].sort()).toEqual(data.expected.all);
    expect(refs.clash).toEqual([]);
  });

  it("takes the loose PDF's name when one PDF is both a source's and loose", () => {
    const project = structuredClone(data.project);
    const own = project.research!.sources[1].pdf!;
    project.research!.pdfs!.push({ id: "again", name: "renamed.pdf", assetId: own.assetId, byteLength: 10 });
    expect(projectAssetRefs(project).pdfs.get(own.assetId)).toBe("renamed.pdf");
    expect(bundleAssetRefs(project, []).clash).toEqual([]);
  });

  it("names an id used as more than one kind, in any version", () => {
    const [[pageCopy], [pdf]] = [data.expected.project.pageCopies, data.expected.project.pdfs[0]];
    const asPicture = (id: string) => {
      const version = structuredClone(data.versions[1]);
      version.entries[0].content = picture(id);
      return version;
    };
    expect(bundleAssetRefs(data.project, [asPicture(pageCopy)]).clash).toEqual([pageCopy]);
    expect(bundleAssetRefs(data.project, [asPicture(pdf)]).clash).toEqual([pdf]);
    const version = structuredClone(data.versions[1]);
    version.research!.pdfs![0].assetId = pageCopy;
    expect(bundleAssetRefs(data.project, [version]).clash).toEqual([pageCopy]);
  });

  it("finds nothing in a project with no research", () => {
    const project = structuredClone(data.versions[1]);
    delete project.research;
    expect(lists(projectAssetRefs(project))).toEqual({ images: [], pageCopies: [], pdfs: [] });
  });
});
