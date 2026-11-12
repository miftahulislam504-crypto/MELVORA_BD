import type { SVGProps } from "react";
import type { IconKey } from "@/lib/home-content";
import { BoltIcon, CashIcon, DiamondIcon, GiftIcon, HeadsetIcon, HeartIcon, HelpIcon, PackageIcon, PinIcon, ReturnIcon, ShieldCheckIcon, StarIcon, TagIcon, TruckIcon } from "./icons";

const ICONS: Record<IconKey, (p: SVGProps<SVGSVGElement>) => React.JSX.Element> = {
  truck: TruckIcon,
  cash: CashIcon,
  shield: ShieldCheckIcon,
  headset: HeadsetIcon,
  return: ReturnIcon,
  diamond: DiamondIcon,
  bolt: BoltIcon,
  heart: HeartIcon,
  gift: GiftIcon,
  tag: TagIcon,
  pin: PinIcon,
  help: HelpIcon,
  package: PackageIcon,
  star: StarIcon,
};

/** The icon an admin picked by name (Admin > Homepage). */
export default function FeatureIcon({ name, ...props }: { name: IconKey } & SVGProps<SVGSVGElement>) {
  const Icon = ICONS[name] ?? StarIcon;
  return <Icon {...props} />;
}
