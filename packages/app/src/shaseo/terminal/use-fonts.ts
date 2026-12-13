import { useFonts } from "expo-font";
const sources = {
  ShaseoNerdSymbols: require("../../../assets/fonts/SymbolsNerdFontMono-Regular.ttf"),
};
/** One shared Expo font registration; never queries or installs host fonts. */
export function useTerminalFonts() {
  return useFonts(sources);
}
