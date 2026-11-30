'use client';

import { useStaffAccess } from '@/lib/staff-access';
import { LetterheadSection } from '../letterhead-section';
import { LogoSection } from '../logo-section';

/**
 * Logo e timbre só são editáveis por quem edita os dados cadastrais (mesma
 * regra de antes; o timbre, #965, segue a logo).
 */
export function LogoIfClinicAdmin() {
  const can = useStaffAccess();
  return can('/api/settings/clinic-info') ? (
    <>
      <LogoSection />
      <LetterheadSection />
    </>
  ) : null;
}
