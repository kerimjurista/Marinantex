// NEXT_PUBLIC_* değerleri build anında koda gömülür; değiştirince yeniden build/deploy gerekir.
export const isAracSihirbaziEnabled = process.env.NEXT_PUBLIC_FEATURE_ARAC_SIHIRBAZI === 'true';
