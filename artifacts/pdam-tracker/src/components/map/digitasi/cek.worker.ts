import { periksaJaringan, type Fitur } from '@/lib/topologiDigitasi';
self.onmessage = ({ data }: { data: Fitur[] }) => self.postMessage(periksaJaringan(data));
