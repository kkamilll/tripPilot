import { KRAKOW, LISBON } from "@/demo/data";
import Page from "./page";

export const dynamicParams = false;
export const generateStaticParams = () => [{ id: KRAKOW }, { id: LISBON }];

// Osobny komponent, bo przy samym re-eksporcie Next.js pomija generateStaticParams.
export default function DemoPage() {
  return <Page />;
}
