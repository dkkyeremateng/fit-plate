package draw

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png" // one service sends these
)

const (
	side     = 560 // of a drawing that is kept. The biggest place it has on a screen is about half of this, and sharp screens show twice as much
	mostSide = 4096
)

// tidy cuts a drawing to its plate, so that a round frame has no white around it, and makes it small.
func tidy(raw []byte) ([]byte, error) {
	size, _, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || size.Width < side/2 || size.Height < side/2 || size.Width > mostSide || size.Height > mostSide {
		return nil, fmt.Errorf("%w: the drawing can't be read", errNo)
	}
	picture, _, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, fmt.Errorf("%w: the drawing can't be read", errNo)
	}
	var out bytes.Buffer
	err = jpeg.Encode(&out, shrink(picture, plate(picture), side), &jpeg.Options{Quality: 88})
	return out.Bytes(), err
}

// onWhite is a pixel as it looks on white paper.
func onWhite(c color.Color) (r, g, b uint32) {
	r, g, b, a := c.RGBA()
	return r + 0xffff - a, g + 0xffff - a, b + 0xffff - a
}

// plate finds the square around what was drawn. The soft shadow next to it is nearly white, and doesn't count.
func plate(p image.Image) image.Rectangle {
	all := p.Bounds()
	const white = 0xe4e4
	row, column := make([]int, all.Dy()), make([]int, all.Dx())
	for y := range row {
		for x := range column {
			if r, g, b := onWhite(p.At(all.Min.X+x, all.Min.Y+y)); min(r, g, b) < white {
				row[y]++
				column[x]++
			}
		}
	}
	ends := func(counts []int) (from, to int) {
		few := len(counts) / 100 // a stray dot isn't the edge of a plate
		for from = 0; from < len(counts) && counts[from] <= few; from++ {
		}
		for to = len(counts); to > from && counts[to-1] <= few; to-- {
		}
		return from, to
	}
	left, right := ends(column)
	top, bottom := ends(row)
	short := min(all.Dx(), all.Dy())
	wide := max(right-left, bottom-top)
	if wide < short/2 || wide > short { // not a plate on white, so only the edge goes
		wide = short * 100 / 108
		left, right, top, bottom = 0, all.Dx(), 0, all.Dy()
	}
	wide = wide * 99 / 100 // the outline covers the last of the white
	x := min(max((left+right-wide)/2, 0), all.Dx()-wide)
	y := min(max((top+bottom-wide)/2, 0), all.Dy()-wide)
	return image.Rect(x, y, x+wide, y+wide).Add(all.Min)
}

// shrink draws a square part of a picture at another size. Each new pixel is the middle of the ones it covers.
func shrink(p image.Image, from image.Rectangle, side int) *image.RGBA {
	out := image.NewRGBA(image.Rect(0, 0, side, side))
	wide := from.Dx()
	for y := range side {
		for x := range side {
			x0, y0 := x*wide/side, y*wide/side
			x1, y1 := max(x0+1, (x+1)*wide/side), max(y0+1, (y+1)*wide/side)
			var red, green, blue, n uint64
			for py := y0; py < y1; py++ {
				for px := x0; px < x1; px++ {
					r, g, b := onWhite(p.At(from.Min.X+px, from.Min.Y+py))
					red, green, blue, n = red+uint64(r), green+uint64(g), blue+uint64(b), n+1
				}
			}
			out.SetRGBA(x, y, color.RGBA{uint8(red / n >> 8), uint8(green / n >> 8), uint8(blue / n >> 8), 255})
		}
	}
	return out
}
