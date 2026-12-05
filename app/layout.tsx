import {HostedSnapshotProvider} from './hosted-dashboard';
import type { Metadata } from 'next';
import { GeistSans } from 'geist/font/sans';
import './styles.css';

export const metadata:Metadata={title:'Contest Analytics · Newton School',description:'Contest standings, performance, and transparent rankings for your course.'};
export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="en" className={GeistSans.variable} suppressHydrationWarning><body><HostedSnapshotProvider>{children}</HostedSnapshotProvider></body></html>;
}
