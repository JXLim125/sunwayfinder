"use client";

import { useEffect, useState, type FormEvent } from "react";
import { focusAndGlide } from "@/app/(public)/glide";
import { PhotoInput } from "@/components/photo-input";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Person } from "./logic";

/** Who takes the item. Filled in with the person it is kept for. */
export function ClaimForm({
  kept,
  pending,
  busy,
  onClaim,
  onCancel,
}: {
  kept: Person | null;
  pending: boolean;
  busy: boolean;
  onClaim: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const [noPhoto, setNoPhoto] = useState(false);
  // Kept for "Take a photo after all". Without their fields they are not posted.
  const [photo, setPhoto] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    focusAndGlide(document.getElementById("field-name"));
  }, []);

  useEffect(() => {
    if (noPhoto) focusAndGlide(document.getElementById("field-noPhotoReason"));
  }, [noPhoto]);

  return (
    <section className="panel do">
      <h2>{kept ? `Give it to ${kept.name}` : "Record a claim"}</h2>
      <p className="mut">Let the person describe it first. Then compare with the facts, and look at the ID.</p>
      <form onSubmit={onClaim} noValidate>
        <div className="two">
          <Field
            label="Full name"
            name="name"
            defaultValue={kept?.name}
            required
            missing="Enter the name of the person."
            maxLength={100}
            autoComplete="off"
          />
          <Field
            label="ID number"
            hint="Student, staff, IC or passport number."
            name="loginId"
            defaultValue={kept?.loginId}
            required
            maxLength={30}
            pattern="[\s\-]*([A-Za-z0-9][\s\-]*){5,20}"
            missing="Enter the ID of the person."
            wrong="An ID has 5 to 20 letters or digits."
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {noPhoto ? (
          <Field
            label="Why is there no photo?"
            name="noPhotoReason"
            required
            missing="Write why there is no photo."
            maxLength={200}
            autoComplete="off"
          />
        ) : (
          <>
            <PhotoInput
              id="claim-photo"
              name="photo"
              label="Photo of the person with the item"
              capture="environment"
              required
              initialFile={photo}
              onChange={setPhoto}
            />
            <Field
              as="checkbox"
              label="The person agrees that this photo is stored as proof."
              name="consent"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
              missing="Ask the person, then tick this box."
            />
          </>
        )}
        <Button variant="plain" className="swap" onClick={() => setNoPhoto(!noPhoto)}>
          {noPhoto ? "Take a photo after all" : "The person does not want a photo"}
        </Button>
        <div className="row">
          <Button type="submit" pending={pending} pendingLabel="Saving…" disabled={busy}>
            Record claim
          </Button>
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
