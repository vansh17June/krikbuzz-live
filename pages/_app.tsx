import type { AppProps } from 'next/app'
import { SessionProvider } from 'next-auth/react'
import '@fontsource-variable/inter/index.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '../ui/style.css'
import '../ui/responsive.css'
export default function App({ Component, pageProps }: AppProps) {
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <Component {...pageProps} />
    </SessionProvider>
  )
}
