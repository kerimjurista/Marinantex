import { useSyncExternalStore, type ReactNode, type SVGProps } from 'react';

/**
 * Menünün kendi ikonları: bir avukatın masasındaki ve bürosundaki nesneler.
 * Kural tektir: ince çizgiyle çizilir, yalnız bir parçası doludur (.mark). Dolu parçanın rengini menü belirler.
 */
type Props = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number | string };
const draw = (name: string, children: ReactNode) => {
  const Icon = ({ size = 24, ...rest }: Props) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...rest}>
      {children}
    </svg>
  );
  Icon.displayName = name;
  return Icon;
};
/** Dolu parça; içindeki boşluklar zemini gösterir. */
const Mark = ({ d }: { d: string }) => <path className="mark" d={d} fill="var(--mark, currentColor)" fillRule="evenodd" stroke="none" />;

/** Masa lambası */
export const LampIcon = draw('LampIcon', <>
  <Mark d="M8.1 3.9h7.8c.5 0 .9.3 1.1.7l2.7 6c.2.5-.1 1-.7 1H5c-.6 0-.9-.5-.7-1l2.7-6c.2-.4.6-.7 1.1-.7z" />
  <path d="M12 1.9v1.6M12 12v6.4M16.2 12v2.7M6.8 20.7h10.4M8.4 20.5c.3-1.4 1.7-2.1 3.6-2.1s3.3.7 3.6 2.1" />
  <circle cx="16.2" cy="15.8" r=".9" fill="currentColor" stroke="none" />
</>);

/** İçinden evrak taşan dosya */
export const DossierIcon = draw('DossierIcon', <>
  <path d="M3.6 10V5.7c0-.6.4-1 1-1h4.1l1.7 1.9h1.8M12.2 10l.9-6.2 6.6 1-.8 5.2" />
  <Mark d="M2.7 10.9c-.1-.6.3-1.1.9-1.1h16.8c.6 0 1 .5.9 1.1l-1.2 8.6c-.1.5-.5.9-1 .9H4.9c-.5 0-.9-.4-1-.9zM8.3 13.6v2.6h7.4v-2.6z" />
</>);

/** Müvekkil kartı */
export const ClientCardIcon = draw('ClientCardIcon', <>
  <path d="M4 5.2h16c.6 0 1 .4 1 1v11.6c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1V6.2c0-.6.4-1 1-1zM14.6 9.7h3.6M14.6 12.5h3.6M14.6 15.3h2.1" />
  <Mark d="M8.7 7.9a2.15 2.15 0 1 1 0 4.3 2.15 2.15 0 0 1 0-4.3zM5.2 16.2c.1-2 1.5-3.2 3.5-3.2s3.4 1.2 3.5 3.2z" />
</>);

const never = () => () => {};
const day = () => String(new Date().getDate());
/** Yapraklı duvar takvimi; yaprakta bugünün günü yazar. */
const Today = () => (
  <text x="12" y="17.3" textAnchor="middle" fontSize="9.2" fontWeight="700" fill="currentColor" stroke="none" style={{ letterSpacing: '-.04em' }}>
    {useSyncExternalStore(never, day, () => '')}
  </text>
);
export const LeafCalendarIcon = draw('LeafCalendarIcon', <>
  <path d="M3.7 8.5v9.8c0 .6.4 1 1 1h14.6c.6 0 1-.4 1-1V8.5M6.2 21.7h11.6" />
  <Mark d="M4.7 3h14.6c.6 0 1 .4 1 1v4.7H3.7V4c0-.6.4-1 1-1zM8 4.7a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2zm8 0a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2z" />
  <Today />
</>);

/** Kıskaçlı yazı altlığı */
export const ClipboardIcon = draw('ClipboardIcon', <>
  <path d="M8 5H6c-.6 0-1 .4-1 1v13.8c0 .6.4 1 1 1h12c.6 0 1-.4 1-1V6c0-.6-.4-1-1-1h-2M8 12.9l2.6 2.7 5.3-6" />
  <Mark d="M10.3 3.5a1.75 1.75 0 0 1 3.4 0h1.5c.4 0 .8.4.8.8v2.3c0 .4-.4.8-.8.8H8.8a.8.8 0 0 1-.8-.8V4.3c0-.4.4-.8.8-.8z" />
</>);

/** Kum saati */
export const HourglassIcon = draw('HourglassIcon', <>
  <path d="M5.6 3.3h12.8M5.6 20.7h12.8M7.2 3.5v3c0 2.7 3.6 3.7 3.6 5.5s-3.6 2.8-3.6 5.5v3M16.8 3.5v3c0 2.7-3.6 3.7-3.6 5.5s3.6 2.8 3.6 5.5v3M12 11.3v3" />
  <Mark d="M8.6 19.3c0-2.3 1.9-3.7 3.4-4.6 1.5.9 3.4 2.3 3.4 4.6zM9.2 7.4h5.6c-.6 1.1-1.9 1.9-2.8 2.9-.9-1-2.2-1.8-2.8-2.9z" />
</>);

/** Buzlu camlı büro kapısı */
export const OfficeDoorIcon = draw('OfficeDoorIcon', <>
  <path d="M2.8 20.7h18.4M5.8 20.5V4.2c0-.6.4-1 1-1h10.4c.6 0 1 .4 1 1v16.3M8.8 16.8h3.6" />
  <Mark d="M8.3 5.7h7.4v7.6H8.3zM9.7 8.3v1.2h4.6V8.3z" />
  <circle cx="15.3" cy="16.7" r=".95" fill="currentColor" stroke="none" />
</>);

/** Katlanmış gazete */
export const NewspaperIcon = draw('NewspaperIcon', <>
  <path d="M17.2 19.8H5.3a2.3 2.3 0 0 1-2.3-2.3V5c0-.6.4-1 1-1h12.2c.6 0 1 .4 1 1v12.6a2.1 2.1 0 0 0 4.2 0V8.6h-4M6 7.3h8.2M12.7 11h1.5M12.7 13.8h1.5M6 16.7h8.2" />
  <Mark d="M5.8 10.2h4.8v4.4H5.8z" />
</>);

/** Karşılıklı konuşma */
export const TalkIcon = draw('TalkIcon', <>
  <path d="M15.8 8.3h3.7c.8 0 1.5.7 1.5 1.5v6c0 .8-.7 1.5-1.5 1.5h-.9v3l-3.3-3h-4.7c-.7 0-1.3-.5-1.5-1.1" />
  <Mark d="M4.5 3.5h8.8c.8 0 1.5.7 1.5 1.5v6.3c0 .8-.7 1.5-1.5 1.5H8.4L5 15.9v-3.1h-.5c-.8 0-1.5-.7-1.5-1.5V5c0-.8.7-1.5 1.5-1.5zM5.7 6.4v1.3h6.4V6.4zm0 2.7v1.3h4.2V9.1z" />
</>);

/** Ayaklı masa küresi */
export const DeskGlobeIcon = draw('DeskGlobeIcon', <>
  <circle cx="11.4" cy="9.7" r="6" />
  <path d="M15.7 2.6a8.3 8.3 0 0 1-9.5 13.5M11.4 18v2.7M7.6 20.8h7.6" />
  <Mark d="M8.3 5.5c1.5-1 3.5-1.1 4.6-.5.3 1-.5 1.7-1.4 2 .2 1.1-.6 1.5-1.4 1.7.5.8 1.8.5 2.5 1.3.8.9-.1 2.4-1 3.7-1.3-.4-1.3-2-2.2-2.9-1.2-1-2.3-1.4-2.8-2.4.1-1.1.8-2.2 1.7-2.9z" />
</>);

/** Dolma kalem ucu */
export const NibIcon = draw('NibIcon', <>
  <path d="M12 21.8c1.7-4.3 6.3-6.3 6.3-10.7 0-1.8-1-3-1.7-4.6H12M12 13.7v7.7" />
  <Mark d="M12 6.5H7.4c-.7 1.6-1.7 2.8-1.7 4.6 0 4.4 4.6 6.4 6.3 10.7v-8a1.9 1.9 0 0 1 0-3.8zM7.3 2.2h9.4v2.9H7.3z" />
  <circle cx="12" cy="11.9" r="1.8" />
</>);

/** Kaşe */
export const StampIcon = draw('StampIcon', <>
  <path d="M10.4 9.6c.5 1.8.3 3.2-.6 4.4M13.6 9.6c-.5 1.8-.3 3.2.6 4.4M5.2 14h13.6c.7 0 1.2.5 1.2 1.2v2.1H4v-2.1c0-.7.5-1.2 1.2-1.2zM5.8 20.6h12.4" />
  <Mark d="M12 2.6c2.3 0 4 1.6 4 3.7 0 1.9-1.3 3.4-2.9 3.4h-2.2C9.3 9.7 8 8.2 8 6.3c0-2.1 1.7-3.7 4-3.7z" />
</>);

/** Daktilo */
export const TypewriterIcon = draw('TypewriterIcon', <>
  <path d="M7.2 9.4V3.3h9.6v6.1M9.6 6.2h4.8M3 9.6h2.3M18.7 9.6H21M5.3 8.3v2.6M18.7 8.3v2.6" />
  <Mark d="M5.3 9.6h13.4l2.2 9.7c.1.6-.3 1.1-.9 1.1H4c-.6 0-1-.5-.9-1.1zM7.6 12.4v1.3h1.5v-1.3zm3.65 0v1.3h1.5v-1.3zm3.65 0v1.3h1.5v-1.3zM7 15.1v1.3h1.5v-1.3zm2.85 0v1.3h4.3v-1.3zm5.65 0v1.3H17v-1.3z" />
</>);

/** Rafta mevzuat ve içtihat ciltleri */
export const VolumesIcon = draw('VolumesIcon', <>
  <path d="M2.6 20.5h18.8M3.6 20.3V6.4h3.7v13.9M3.8 9.6h3.3M14.3 6l3.3-1 4 14.2M14.3 6l4 14.3M15.3 9.4l3.2-.9" />
  <Mark d="M8.7 3.4h4.2c.3 0 .5.2.5.5v16.5H8.2V3.9c0-.3.2-.5.5-.5zM9.3 6.2v1.2h3V6.2zm0 2.3v3.3h3V8.5zm0 8.3V18h3v-1.2z" />
</>);

/** Cübbeli avukat */
export const GownIcon = draw('GownIcon', <>
  <circle cx="12" cy="6.8" r="3.5" />
  <path d="M4.3 20.7v-2.4c0-2.7 1.7-4.4 4.6-5.1M19.7 20.7v-2.4c0-2.7-1.7-4.4-4.6-5.1M4.3 20.7h15.4" />
  <Mark d="M9 12.7l3 4.3 3-4.3 1.9.8L13 20.7h-2L7.1 13.5z" />
</>);

/** Mum mühür */
export const SealIcon = draw('SealIcon', <>
  <path d="M8.3 15.2L6.8 21.2l3.2-1.4 2 1.7 2-1.7 3.2 1.4-1.5-6" />
  <Mark d="M12 2.4l1.7 1.2 2.1-.3.9 1.9 1.9.9-.3 2.1L19.5 9.9l-1.2 1.7.3 2.1-1.9.9-.9 1.9-2.1-.3-1.7 1.2-1.7-1.2-2.1.3-.9-1.9-1.9-.9.3-2.1L4.5 9.9l1.2-1.7-.3-2.1 1.9-.9.9-1.9 2.1.3zM12 6.2a3.7 3.7 0 1 0 0 7.4 3.7 3.7 0 0 0 0-7.4z" />
</>);

/** Sürgüler */
export const SlidersIcon = draw('SlidersIcon', <>
  <path d="M3.5 6.5h8.2M17.3 6.5h3.2M3.5 12h2.7M11.8 12h8.7M3.5 17.5h10.2M19.3 17.5h1.2" />
  <Mark d="M14.5 4a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM9 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM16.5 15a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z" />
</>);

/** Davet zarfı */
export const EnvelopeIcon = draw('EnvelopeIcon', <>
  <path d="M3.2 8v10.3c0 .6.4 1 1 1h15.6c.6 0 1-.4 1-1V8M3.6 18.9l5.7-5.2M20.4 18.9l-5.7-5.2" />
  <Mark d="M4.2 4.7h15.6c.6 0 1 .4 1 1v1.1L12 13.7 3.2 6.8V5.7c0-.6.4-1 1-1z" />
</>);

/** Büro çöp sepeti ve buruşturulmuş kâğıt */
export const WastebasketIcon = draw('WastebasketIcon', <>
  <path d="M4.7 9.8h14.6M5.7 10l1.5 10c.1.5.5.9 1 .9h7.6c.5 0 .9-.4 1-.9l1.5-10M9.6 13l.5 5M14.4 13l-.5 5" />
  <Mark d="M9.3 2.9l3.3-.4 2.9 1.5.7 2.7-1.5 1.9H8.6L7.3 6.1z" />
</>);

/** Menüyü daraltma: açık ve kapalı kitap sırtı */
export const FoldIcon = draw('FoldIcon', <>
  <path d="M4 4.5h16v15H4zM13.8 9.3L11.3 12l2.5 2.7" />
  <Mark d="M4 4.5h3.5v15H4z" />
</>);
export const UnfoldIcon = draw('UnfoldIcon', <>
  <path d="M4 4.5h16v15H4zM12 9.3l2.5 2.7-2.5 2.7" />
  <Mark d="M4 4.5h3.5v15H4z" />
</>);

/** Yeni sohbet: boş sayfa ve üzerine değen kalem ucu */
export const FreshPageIcon = draw('FreshPageIcon', <>
  <path d="M13.2 3.4H5.6c-.6 0-1 .4-1 1v15.2c0 .6.4 1 1 1h11.2c.6 0 1-.4 1-1v-7M8 16.6h4.2" />
  <Mark d="M18.4 2.3l3.3 3.3-7.4 7.4-4.5 1.2 1.2-4.5z" />
</>);
