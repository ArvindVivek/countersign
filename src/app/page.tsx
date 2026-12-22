import type { Metadata } from "next";
import Image from "next/image";
import type { BenchView } from "@/server/contracts";
import { cn } from "@/ui/lib/format";
import { Bento } from "@/ui/site/bento";
import { GlassSeal } from "@/ui/site/glass-seal";
import { Actions, SHELL, SiteHeader, Text } from "@/ui/site/parts";
import { Closing, MobileStory, Numbers } from "@/ui/site/story";
import { TryIt } from "@/ui/site/try-it";
import screen from "@/ui/site/screen.png";
import bench from "../../bench/results/latest.json";

const title = "Countersign: know who could have faked it, before you pay";
const description = "Countersign holds a payment to a new account until two separate parties back it up, including a recorded call to a number you already trust. Free, open code for contractors.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, type: "website", siteName: "Countersign", locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
};

/** The site is always dark: the glass needs it. */
export default function Home() {
  return (
    <div data-theme="dark" className="relative overflow-clip bg-canvas text-ink">
      <i aria-hidden className="absolute -top-[300px] right-[-12%] size-[900px] rounded-full bg-mailbox opacity-[0.13] blur-[140px]" />
      <i aria-hidden className="absolute top-[260px] left-[-18%] size-[700px] rounded-full bg-phone opacity-[0.08] blur-[140px]" />
      <SiteHeader />
      <main id="main" className="relative">
        <div className={cn(SHELL, "grid items-center md:grid-cols-[1.1fr_1fr] md:pt-6")}>
          <GlassSeal look="joined" className="mx-auto w-full max-w-[340px] max-md:-mb-4 md:order-2 md:max-w-[620px] md:scale-110" />
          <div className="relative max-md:text-center">
            <h1 className="text-[40px] leading-[1.02] font-semibold tracking-[-0.04em] md:text-[clamp(44px,5.6vw,72px)]">Know who could have faked it, before you pay.</h1>
            <Text className="mt-5 text-[17px] leading-7 max-md:mx-auto md:max-w-[42ch] md:text-[18px]">When a vendor “changes banks”, Countersign holds the money until two separate parties back it up.</Text>
            <Actions className="mt-8 max-md:justify-center" />
          </div>
        </div>
        <div className={cn(SHELL, "mt-14 md:mt-6")}>
          <div className="glass relative rounded-[20px] border border-line-strong p-1.5 shadow-[0_60px_120px_-40px_#000] md:rounded-[28px] md:p-2.5">
            <Image src={screen} priority sizes="(max-width: 1200px) 100vw, 1140px" alt="A request in Countersign. Harbor Paving wants a new bank account, and the ruling is Not proven, because all three things that agree came from contacts nobody confirmed." className="w-full rounded-[14px] max-md:aspect-[5/6] max-md:object-cover max-md:object-[41%_0] md:rounded-[20px]" />
          </div>
        </div>
        <TryIt />
        <Bento />
        <MobileStory />
        <Numbers bench={bench as BenchView} />
        <Closing />
      </main>
    </div>
  );
}
