import { redirect } from 'next/navigation'

// the demo opens on the School page, like the real coach area
export default function Page() { redirect('/schoolaccess/school') }
