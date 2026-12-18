import { User } from 'firebase/auth';

export async function getLiveClassAuthHeaders(
  user: User | null | undefined
): Promise<Record<string, string>> {
  if (!user) throw new Error('يجب تسجيل الدخول للمتابعة.');
  return {
    Authorization: `Bearer ${await user.getIdToken()}`,
  };
}
