import { Close } from '@mui/icons-material'
import { Box, Button, Dialog, IconButton } from '@mui/material'

import { EmailField, LoginForm, PasswordField } from 'src/components/AuthForm'
import { useSessionStatus } from 'src/hooks/useSessionStatus'

const formatTime = (time) => new Date(time).toLocaleTimeString()

/**
 * Warns before the session expires, and once it has, covers the page with a
 * sign-in dialog so the user can continue without losing their work.
 */
const SessionManager = () => {
  const {
    status,
    expiresAt,
    discardAt,
    email,
    dismissed,
    dismiss,
    reLogin,
    signOut,
  } = useSessionStatus()

  const warning = status === 'warning'
  const expired = status === 'expired'

  const title = warning ? 'Session Will Expire Soon' : 'Session Has Expired'
  const description = warning
    ? `Your session will expire at ${formatTime(expiresAt)}. Sign in again, or close this dialog to save your work.`
    : expired
      ? `Your session has expired. Please sign in again. Any unsaved work will be preserved until ${formatTime(discardAt)}.`
      : ''

  return (
    <Dialog
      open={expired || (warning && !dismissed)}
      onClose={dismiss}
      slotProps={{
        paper: { elevation: warning ? 24 : 1 },
        // Opaque once expired, so the page's data isn't visible behind it.
        backdrop: {
          sx: { backgroundColor: warning ? null : 'background.body' },
        },
      }}
    >
      {dismiss && (
        <Box sx={{ position: 'absolute', top: 0, right: 0 }}>
          <IconButton sx={{ color: 'contrast.main' }} onClick={dismiss}>
            <Close />
          </IconButton>
        </Box>
      )}
      <LoginForm
        action={reLogin}
        title={title}
        defaultValues={{ email }}
        description={description}
        buttonText="Sign In"
        postButtonElements={
          <Button key="sign-out" fullWidth onClick={signOut}>
            Sign out
          </Button>
        }
      >
        <EmailField />
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <PasswordField autoFocus />
      </LoginForm>
    </Dialog>
  )
}

export default SessionManager
