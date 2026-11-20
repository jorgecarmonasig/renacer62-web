const qrLink = document.querySelector("#ampliar-qr");
const qrDialog = document.querySelector("#qr-pantalla");

if (typeof qrDialog.showModal === "function") {
    qrLink.addEventListener("click", event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        qrDialog.showModal();
        event.preventDefault();
        document.documentElement.classList.add("qr-visible");
    });

    qrDialog.addEventListener("close", () => {
        document.documentElement.classList.remove("qr-visible");
        qrLink.focus({ preventScroll: true });
    });
}
