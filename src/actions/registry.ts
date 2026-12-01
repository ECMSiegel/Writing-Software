// Every action is declared in its own file under ./defs and collects itself here.
// Nobody edits a central list: add a file to ./defs.
import.meta.glob("./defs/*.ts", { eager: true });
export * from "./core";
