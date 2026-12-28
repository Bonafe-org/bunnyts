/**
 * Honours NO_COLOR (https://no-color.org): set and not empty means no colour. The library
 * that paints the text only knows FORCE_COLOR and reads it when it is first loaded, so this
 * module has to be imported before anything that draws. An explicit FORCE_COLOR wins.
 */
const env = process.env
if ((env["NO_COLOR"] ?? "") !== "" && env["FORCE_COLOR"] === undefined) env["FORCE_COLOR"] = "0"

export {}
