import { useAuth } from 'src/auth'
import { EmailField } from 'src/components/AuthForm'

import { AuthManage } from '../LoginPage/LoginPage'

const ForgotPasswordPage = () => {
  const { forgotPassword } = useAuth()
  const action = (data) => forgotPassword(data.email)

  return (
    <AuthManage
      title="Forgot Password"
      action={action}
      onSuccess={({ response, openSnackbar }) => {
        return openSnackbar(
          `A link to reset your password was sent to ${response.email}`,
          'success',
          null
        )
      }}
    >
      {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
      <EmailField autoFocus />
    </AuthManage>
  )
}

export default ForgotPasswordPage
