// Moves an element by its title. back: it returns when let go; otherwise it stays where move() put it.
export const draggable = (el, grip, {back = false, touch = false, stir, move}) => {
    let g = null;
    grip.addEventListener('pointerdown', e => {
        if (g || e.button || e.pointerType === 'touch' && !touch)
            return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        g = {id: e.pointerId, x: e.clientX, y: e.clientY, first: el.getBoundingClientRect()};
        el.classList.remove('back');
        if (back)
            el.style.zIndex = 5;
    });
    grip.addEventListener('pointermove', e => {
        if (g?.id !== e.pointerId)
            return;
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        if (back)
            el.style.transform = `translate(${dx}px,${dy}px)`;
        else
            move(dx, dy, g.first);
        stir();
    });
    const up = e => {
        if (g?.id !== e.pointerId)
            return;
        g = null;
        if (back) {
            el.classList.add('back');
            el.style.transform = el.style.zIndex = '';
            // whoever stands on it rides back with it, frame by frame
            const end = performance.now() + 600, ride = () => (stir(), performance.now() < end && requestAnimationFrame(ride));
            ride();
        }
        stir();
    };
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
};
