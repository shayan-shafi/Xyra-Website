import BrainHero from "@/components/BrainHero";
import Explainer from "@/components/Explainer";
import Footer from "@/components/Footer";
import LogoMarquee from "@/components/LogoMarquee";
import HowItWorks from "@/components/how/HowItWorks";
import Pricing from "@/components/Pricing";

// Top to bottom: the hero, the "used by legends at" logo rows, how it works
// (#how: why it's better, then the steps), pricing (#pricing: free 100, $10
// unlimited), then the explainer (#learn): just vent → the phone on its
// canvas, floating screens and stickers → socials → the ask. (The Bouncer conversation and the laptop scene are off the page;
// the code stays.)
export default function Home() {
  return (
    <div className="xyra-canvas min-h-screen">
      <BrainHero />
      <LogoMarquee />
      <HowItWorks />
      <Pricing />
      <div id="learn">
        <Explainer />
      </div>
      <Footer />
    </div>
  );
}
