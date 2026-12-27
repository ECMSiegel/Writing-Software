export type FontStyle = "regular" | "bold" | "italic" | "boldItalic";

export const styleOf = (bold?: boolean, italic?: boolean): FontStyle =>
  bold ? (italic ? "boldItalic" : "bold") : italic ? "italic" : "regular";

export type UserFont = {
  id: string;
  family: string;
  style: FontStyle;
  fileName: string;
  format: "ttf" | "otf";
};

export type FontFile = {
  bytes: Uint8Array;
  postscriptName: string;
};
