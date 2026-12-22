import type { Metadata } from "next";
import { cn } from "@/ui/lib/format";
import { BuiltWith, ForContractors, Limits } from "@/ui/site/closing";
import { HeroLanes } from "@/ui/site/hero-lanes";
import { HowItWorks } from "@/ui/site/how-it-works";
import { MobileCase } from "@/ui/site/mobile-case";
import { Actions, SHELL, SiteFooter, SiteHeader, Text } from "@/ui/site/parts";
import { WhyNow } from "@/ui/site/why-now";

const title = "Countersign: know who could have faked a bank change before you pay";
const description = "Countersign holds a payment to a new account until two separate parties back it up, including a recorded call to a number you already trust. Free, open code for contractors.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  openGraph: { title, description, type: "website", siteName: "Countersign", locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
};

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className={cn(SHELL, "grid lg:min-h-[min(780px,calc(100svh-64px))] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]")}>
          <div className="flex flex-col py-10 md:py-14 lg:border-r lg:border-line-strong lg:pr-12">
            <h1 className="text-[36px] md:text-[50px] lg:text-[clamp(40px,4.1vw,58px)] leading-[1.04] font-semibold tracking-[-0.035em]">When a vendor changes banks, know who could have faked it before you pay.</h1>
            <Text className="mt-6 text-[18px] leading-7">Countersign holds a payment to a new account until two separate parties back it up, including a recorded call to a number you already trust.</Text>
            <Actions className="mt-8" />
            <Text className="mt-8 text-[15px] leading-6 lg:mt-auto lg:pt-10">
              <span className="font-medium text-ink">Try the rule.</span> An email asks to send Harbor Paving’s $48,200 to a new bank account. Choose what the thief controls and see whether the money moves. The company is a practice one, its banks are in test mode and its calls are simulated.
            </Text>
          </div>
          <HeroLanes />
        </div>
        <MobileCase />
        <HowItWorks />
        <WhyNow />
        <ForContractors />
        <Limits />
        <BuiltWith />
      </main>
      <SiteFooter />
    </>
  );
}
