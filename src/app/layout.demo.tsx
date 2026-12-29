import { DemoShell } from "@/demo/DemoShell";
import RootLayout from "./layout";

export { metadata, viewport } from "./layout";

export default function DemoLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <RootLayout>
      <DemoShell>{children}</DemoShell>
    </RootLayout>
  );
}
