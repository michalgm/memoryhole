import { useCallback, useEffect, useState } from 'react'

import { Box, Container, Paper, Typography } from '@mui/material'

import { navigate, routes, useLocation } from '@cedarjs/router'
import { Metadata } from '@cedarjs/web'

import { useAuth } from 'src/auth'
import { EmailField, PasswordField, LoginForm } from 'src/components/AuthForm'
import Link from 'src/components/utils/Link'

export const AuthManage = ({
  title,
  action,
  monitorAuth = false,
  postButtonElements = [],
  header,
  onSuccess,
  children,
}) => {
  const { isAuthenticated, logOut, getCurrentUser } = useAuth()
  const { search } = useLocation()
  const [checkedAuth, setCheckedAuth] = useState(false)

  const redirect = useCallback(() => {
    const params = new URLSearchParams(search)
    let to = routes.home()
    if (params.get('redirectTo')) {
      const redirectPath = params.get('redirectTo')
      to = redirectPath
    }
    params.delete('redirectTo')
    const query = params.toString()
    navigate(`${to}${query ? `?${query}` : ''}`)
  }, [search])

  useEffect(() => {
    if (isAuthenticated) {
      navigate(routes.home())
    }
  }, [isAuthenticated])

  useEffect(() => {
    if (monitorAuth) {
      ;(async () => {
        if (!checkedAuth && isAuthenticated) {
          try {
            await getCurrentUser()
            redirect()
          } catch {
            logOut()
          }
          setCheckedAuth(true)
        }
      })()
    } else {
      if (isAuthenticated) {
        redirect()
      }
    }
  }, [
    isAuthenticated,
    redirect,
    getCurrentUser,
    logOut,
    checkedAuth,
    monitorAuth,
  ])

  return (
    <>
      <Metadata title={title} />
      {header && (
        <header>
          <Typography
            sx={{
              color: 'primary.main',
              p: 5,
              pb: 2,
              textAlign: 'center',
              fontWeight: 500,
              letterSpacing: 0,
            }}
            variant="h1"
          >
            {header}
          </Typography>
        </header>
      )}
      <main>
        <Container maxWidth="xs">
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              pt: 5,
            }}
          >
            <Paper sx={{ width: '100%', overflow: 'hidden' }}>
              <LoginForm
                postButtonElements={postButtonElements}
                onSuccess={onSuccess}
                action={action}
                title={title}
                redirect={redirect}
              >
                {children}
              </LoginForm>
            </Paper>
          </Box>
        </Container>
      </main>
    </>
  )
}

const LoginPage = () => {
  const { logIn } = useAuth()

  const action = (data) =>
    logIn({
      username: data.email,
      password: data.password,
    })

  return (
    <AuthManage
      title="Sign In"
      action={action}
      onSuccess={({ redirect }) => redirect()}
      header="Welcome to the Memoryhole!"
      monitorAuth
      postButtonElements={[
        <Box
          key="forgot-password"
          sx={{ pt: 2, textAlign: 'right', width: '100%' }}
        >
          <Typography variant="body2">
            <Link to={routes.forgotPassword()}>Forgot Password?</Link>
          </Typography>
        </Box>,
      ]}
    >
      {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
      <EmailField autoFocus />
      <PasswordField />
    </AuthManage>
  )
}

export default LoginPage
