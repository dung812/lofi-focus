import type { Component } from 'svelte';
import type { SVGAttributes } from 'svelte/elements';
import ICar from '~icons/lucide/car-front';
import IRain from '~icons/lucide/cloud-rain';
import IUsers from '~icons/lucide/users';
import IFlame from '~icons/lucide/flame';
import ICampfire from '~icons/lucide/flame-kindling';
import IFan from '~icons/lucide/fan';
import IBell from '~icons/lucide/bell-ring';
import ITrees from '~icons/lucide/trees';
import IDrizzle from '~icons/lucide/cloud-drizzle';
import IBird from '~icons/lucide/bird';
import IWind from '~icons/lucide/wind';
import IDroplets from '~icons/lucide/droplets';
import IWaves from '~icons/lucide/waves';
import ISailboat from '~icons/lucide/sailboat';
import IStorm from '~icons/lucide/cloud-lightning';
import ISnow from '~icons/lucide/snowflake';
import IFallback from '~icons/lucide/volume-2';

type IconComponent = Component<SVGAttributes<SVGSVGElement>>;

/** The mixer's icons for the ambient sounds, by the Lucide name the manifest uses (src/content/ambiences.ts). */
const icons: Record<string, IconComponent> = {
  'car-front': ICar,
  'cloud-rain': IRain,
  users: IUsers,
  flame: IFlame,
  'flame-kindling': ICampfire,
  fan: IFan,
  'bell-ring': IBell,
  trees: ITrees,
  'cloud-drizzle': IDrizzle,
  bird: IBird,
  wind: IWind,
  droplets: IDroplets,
  waves: IWaves,
  sailboat: ISailboat,
  'cloud-lightning': IStorm,
  snowflake: ISnow,
};

/** The icon for a manifest icon name; an unknown name gets a plain speaker instead of nothing. */
export const ambienceIcon = (name: string): IconComponent => icons[name] ?? IFallback;
