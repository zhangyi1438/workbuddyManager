import { Redirect } from 'expo-router';
import { useApp } from '@/context/AppContext';

export default function Index() {
  const { authenticated } = useApp();
  return <Redirect href={authenticated ? '/(tabs)' : '/login'} />;
}
