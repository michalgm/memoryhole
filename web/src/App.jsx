import '@fontsource/roboto/300.css'
import '@fontsource/roboto/400.css'
import '@fontsource/roboto/500.css'
import '@fontsource/roboto/700.css'
import './index.css'

import * as React from 'react'

import { ApolloLink } from '@apollo/client'
import { removeTypenameFromVariables } from '@apollo/client/link/remove-typename'
import { CssBaseline } from '@mui/material'
import InitColorSchemeScript from '@mui/material/InitColorSchemeScript'
import { ThemeProvider } from '@mui/material/styles'
import { LocalizationProvider } from '@mui/x-date-pickers'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import { ConfirmProvider } from 'material-ui-confirm'

import { CedarProvider, FatalErrorBoundary } from '@cedarjs/web'
import { CedarApolloProvider } from '@cedarjs/web/apollo/CedarApolloProvider'

import possibleTypes from 'src/graphql/possibleTypes'
import FatalErrorPage from 'src/pages/FatalErrorPage'
import Routes from 'src/Routes'

import { AuthProvider, useAuth } from './auth'
import SessionManager from './components/SessionManager'
import { SnackBarProvider } from './components/utils/SnackBar'
import ErrorHandler, { blockExpiredSessionLink } from './lib/ErrorHandler'
import theme from './theme'
const removeTypenameLink = removeTypenameFromVariables()
// Inject error handler into Apollo Link chain
const link = (rwlinks) =>
  ApolloLink.from([
    ErrorHandler,
    removeTypenameLink,
    ...rwlinks.flatMap((l) =>
      l.name === 'authMiddleware' ? [l.link, blockExpiredSessionLink] : [l.link]
    ),
  ])

const graphQLClientConfig = {
  link,

  cacheConfig: {
    possibleTypes: possibleTypes.possibleTypes,
  },
}

const App = () => {
  return (
    <React.Fragment>
      <FatalErrorBoundary page={FatalErrorPage}>
        <ThemeProvider theme={theme} defaultMode={'system'} noSsr>
          <InitColorSchemeScript defaultMode={'system'} attribute="class" />
          <CssBaseline />
          <SnackBarProvider>
            <CedarProvider titleTemplate="%PageTitle | %AppTitle">
              <AuthProvider>
                <CedarApolloProvider
                  useAuth={useAuth}
                  graphQLClientConfig={graphQLClientConfig}
                >
                  <LocalizationProvider dateAdapter={AdapterDayjs}>
                    <ConfirmProvider
                      defaultOptions={{
                        confirmationButtonProps: {
                          variant: 'contained',
                          color: 'secondary',
                        },
                        cancellationButtonProps: { variant: 'outlined' },
                      }}
                    >
                      <SessionManager />
                      <Routes />
                    </ConfirmProvider>
                  </LocalizationProvider>
                </CedarApolloProvider>
              </AuthProvider>
            </CedarProvider>
          </SnackBarProvider>
        </ThemeProvider>
      </FatalErrorBoundary>
    </React.Fragment>
  )
}

export default App
