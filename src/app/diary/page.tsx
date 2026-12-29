"use client";

import React, { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { DiaryPage } from "@/components/diary/DiaryPage";

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <DiaryPage />
      </Suspense>
    </AppShell>
  );
}
