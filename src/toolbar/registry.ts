// Every toolbar group is declared in its own file under ./groups and collects itself here.
// Nobody edits a central list: add a file to ./groups.
import.meta.glob("./groups/*.tsx", { eager: true });
export * from "./core";
