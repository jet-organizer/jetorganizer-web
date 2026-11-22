"use client";

import { Button, Card, Link, Modal } from "@heroui/react";

export function HeroUIDemo() {
  return (
    <Card className="mt-8 gap-5 border border-border p-6 sm:p-8">
      <Card.Header className="gap-2">
        <Card.Title>Interaction demo</Card.Title>
        <Card.Description>
          Open the dialog, then close it with the button or the Escape key.
        </Card.Description>
      </Card.Header>
      <Card.Footer className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Modal>
          <Button>Open dialog</Button>
          <Modal.Backdrop>
            <Modal.Container placement="center" size="sm">
              <Modal.Dialog>
                <Modal.Header>
                  <Modal.Heading>HeroUI is working</Modal.Heading>
                </Modal.Header>
                <Modal.Body>
                  <p>The button opened the HeroUI dialog.</p>
                </Modal.Body>
                <Modal.Footer>
                  <Button slot="close">Close dialog</Button>
                </Modal.Footer>
              </Modal.Dialog>
            </Modal.Container>
          </Modal.Backdrop>
        </Modal>
        <Link href="https://heroui.com/docs/react/getting-started/quick-start">
          HeroUI guide
        </Link>
      </Card.Footer>
    </Card>
  );
}
