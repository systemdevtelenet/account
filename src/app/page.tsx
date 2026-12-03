import { redirect } from "next/navigation";

/** Routes the application entry point to the appropriate authenticated or sign-in experience. */
export default function Home() {
  // Keep the root URL as a shortcut to the primary dashboard route.
  redirect("/dashboard");
}
