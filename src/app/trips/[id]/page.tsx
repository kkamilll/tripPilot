"use client";

import { useParams } from "next/navigation";
import React, { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { TripPage } from "@/components/trip/TripPage";

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell>
      <Suspense>
        <TripPage key={id} id={id} />
      </Suspense>
    </AppShell>
  );
}
