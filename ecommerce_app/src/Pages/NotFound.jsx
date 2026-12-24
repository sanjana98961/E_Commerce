import React from "react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/ui";

const NotFound = () => (
  <div className="container-page py-16">
    <EmptyState title="Page not found" message="The page you're looking for doesn't exist or has moved."
      action={<Link to="/" className="btn-primary">Back to home</Link>} />
  </div>
);

export default NotFound;
