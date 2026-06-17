import { Redirect } from 'expo-router';
import React from 'react';

export default function SchoolSelectRedirect() {
  return <Redirect href="/(auth)/welcome" />;
}
