/** Text cut to a length, without the half of an emoji a cut may leave at an end: the Mac's store refuses such a project. */
export const wholeText = (text: string) => text.replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, "");
