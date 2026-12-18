import { useEffect } from 'react'

import { navigate, routes } from '@cedarjs/router'

import { useAuth } from 'src/auth'
import { NewPasswordFields } from 'src/components/AuthForm'
import { useDisplayError } from 'src/components/utils/SnackBar'

import { AuthManage } from '../LoginPage/LoginPage'

const ResetPasswordPage = ({ resetToken }) => {
  const { validateResetToken, resetPassword } = useAuth()
  const displayError = useDisplayError()

  useEffect(() => {
    const validateToken = async () => {
      const response = await validateResetToken(resetToken)
      if (response.error) {
        displayError(response.error)
      }
    }
    validateToken()
  }, [resetToken, validateResetToken, displayError])

  const action = (data) =>
    resetPassword({
      resetToken,
      password: data.password,
    })

  return (
    <>
      <AuthManage
        title="Reset Password"
        action={action}
        onSuccess={async ({ openSnackbar }) => {
          openSnackbar('Password changed! Please sign in.')
          navigate(routes.login())
        }}
      >
        <NewPasswordFields />
      </AuthManage>
    </>
  )
}

export default ResetPasswordPage
