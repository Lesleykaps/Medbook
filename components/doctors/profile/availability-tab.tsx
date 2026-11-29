import Link from 'next/link';
import type { Doctor } from '@/lib/data';
export function AvailabilityTab({doctor}:{doctor:Doctor}) {
  return <section id="availability" className="glass-card p-6"><h2 className="font-semibold">Booking availability</h2><p className="mt-2 text-subtle">Online booking is not available for {doctor.name} in this preview.</p><Link href="/" className="inline-block mt-4 text-accent">View the participating clinic</Link></section>;
}
