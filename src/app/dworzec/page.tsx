import type { Metadata } from "next";
import { StationView } from "@/components/station/StationView";

export const metadata: Metadata = {
  title: "Dworzec: jak dojść na peron · TripPilot",
  description: "Trasa do peronu krok po kroku: schody, windy, przejścia. Warszawa Centralna na danych OpenStreetMap.",
};

export default function StationPage() {
  return <StationView />;
}
