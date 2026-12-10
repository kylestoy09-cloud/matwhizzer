export const revalidate = 300
// A finished dual's result, or a scheduled dual's match card at the same address (src/app/(site)/meets/_shared/DualResultCore.tsx)
import { DualResultCore } from '../_shared/DualResultCore'

export default async function DualMeetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <DualResultCore id={id} />
}
