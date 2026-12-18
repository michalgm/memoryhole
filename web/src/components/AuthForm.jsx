import { useState } from 'react'

import { Key } from '@mui/icons-material'
import { Box, Stack, Typography } from '@mui/material'
import { FormContainer, TextFieldElement } from 'react-hook-form-mui'

import LoadingButton from 'src/components/utils/LoadingButton'
import { useDisplayError, useSnackbar } from 'src/components/utils/SnackBar'

export const EmailField = (props) => (
  <TextFieldElement
    fullWidth
    name="email"
    label="Email"
    id="email"
    autoComplete="username"
    rules={{
      required: 'Email is required',
      validate: (v) =>
        !v ||
        /^[^@\s]+@[^.\s]+\.[^\s]+$/.test(v) ||
        'Email must be formatted like an email',
    }}
    {...props}
  />
)

export const PasswordField = (props) => (
  <TextFieldElement
    fullWidth
    name="password"
    label="Password"
    id="password"
    type="password"
    autoComplete="current-password"
    rules={{ required: 'Password is required' }}
    {...props}
  />
)

export const NewPasswordFields = () => (
  <>
    <PasswordField
      label="New Password"
      autoComplete="new-password"
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
      rules={{
        required: 'New Password is required',
        minLength: {
          value: 8,
          message: 'Password must be at least 8 characters',
        },
      }}
    />
    <PasswordField
      name="confirmNewPassword"
      id="confirmNewPassword"
      label="Confirm New Password"
      autoComplete="new-password"
      rules={{
        required: 'Please confirm your password',
        validate: (v, f) => v === f.password || 'Passwords do not match',
      }}
    />
  </>
)

export const LoginForm = ({
  postButtonElements,
  onSuccess,
  action,
  title,
  buttonText,
  description,
  defaultValues = {},
  children,
  redirect,
}) => {
  const [loading, setLoading] = useState(false)
  const displayError = useDisplayError()
  const { openSnackbar } = useSnackbar()

  const onSubmit = async (data) => {
    setLoading(true)
    let response
    try {
      response = await action(data)
    } catch (error) {
      response = { error }
    }
    if (response.error || response.errors) {
      displayError(response.error || response.errors)
    } else {
      try {
        onSuccess &&
          (await onSuccess({
            response,
            data,
            openSnackbar,
            displayError,
            redirect,
          }))
      } catch (error) {
        displayError(error)
      }
    }
    setLoading(false)
  }

  return (
    <FormContainer
      defaultValues={defaultValues}
      onSuccess={onSubmit}
      autoComplete="on"
    >
      <Stack direction="column" alignItems={'center'}>
        <Box
          sx={{
            bgcolor: 'primary.light',
            width: '100%',
            p: 2,
            textAlign: 'center',
          }}
        >
          <Typography
            variant="h5"
            sx={{
              fontWeight: 600,
              fontSize: `1.5rem`,
              color: 'contrast.main',
            }}
          >
            {title}
          </Typography>
        </Box>

        <Stack spacing={2} sx={{ width: '100%', p: 4 }}>
          {description && (
            <Typography variant="body2" color="textSecondary" sx={{ pb: 2 }}>
              {description}
            </Typography>
          )}
          {children}
          <LoadingButton
            loading={loading}
            sx={{ width: '100%', mt: 2 }}
            type="submit"
            size="large"
            variant="contained"
            color="primary"
            containerProps={{ sx: { width: '100%' } }}
            startIcon={<Key />}
          >
            {buttonText || title}
          </LoadingButton>
          {postButtonElements}
        </Stack>
      </Stack>
    </FormContainer>
  )
}
