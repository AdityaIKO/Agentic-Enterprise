import { redirect } from "next/navigation";
/** There is one office for the whole team, on the first page; the content team has its own on the Content page. Old links come here. */
export default function Office() { redirect("/#office"); }
