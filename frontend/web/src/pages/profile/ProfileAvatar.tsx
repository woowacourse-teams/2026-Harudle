import { css } from '@emotion/react';
import profileFallbackImage from '../../assets/images/profile-fallback.svg';
import { theme } from '../../styles/theme';

type ProfileAvatarSize = 'large' | 'small';

const AVATAR_SIZES: Readonly<Record<ProfileAvatarSize, number>> = {
  large: 70,
  small: 40,
};

const ProfileAvatar = ({
  src,
  size,
}: {
  readonly src: string;
  readonly size: ProfileAvatarSize;
}) => (
  <img
    src={src || profileFallbackImage}
    alt=""
    width={AVATAR_SIZES[size]}
    height={AVATAR_SIZES[size]}
    css={[avatarStyle, size === 'large' && largeAvatarStyle]}
    onError={(event): void => {
      if (event.currentTarget.getAttribute('src') !== profileFallbackImage) {
        event.currentTarget.src = profileFallbackImage;
      }
    }}
  />
);

export default ProfileAvatar;

const avatarStyle = css`
  display: block;
  flex-shrink: 0;
  border: 1px solid ${theme.colors.stroke.outline};
  border-radius: 50%;
  background: ${theme.colors.background.neutralSubtle};
  object-fit: cover;
`;

const largeAvatarStyle = css`
  border-color: ${theme.colors.stroke.brandWeak};
  background: ${theme.colors.background.brandWeak};
`;
