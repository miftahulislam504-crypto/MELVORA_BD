import ListingSkeleton from "@/components/ListingSkeleton";

// Only on the list pages. Product and category pages have no loading file on purpose:
// a loading file makes the server send "200 OK" before it knows the page exists,
// so an unknown product or category could not return a real 404.
export default function Loading() {
  return <ListingSkeleton />;
}
